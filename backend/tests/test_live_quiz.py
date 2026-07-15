from __future__ import annotations

import asyncio
import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from uuid import uuid4

os.environ["THINKTAP_ENV"] = "development"
os.environ["THINKTAP_SECRET_KEY"] = "test-only-secret-key-with-at-least-32-characters"
TEST_DATABASE = Path(tempfile.gettempdir()) / f"thinktap-live-{uuid4().hex}.db"
os.environ["THINKTAP_DATABASE_PATH"] = str(TEST_DATABASE)

from fastapi.testclient import TestClient  # noqa: E402

from main import app  # noqa: E402
from database import get_connection  # noqa: E402
from live_quiz import advance_expired_rooms_once  # noqa: E402
from notifications import send_reset_code  # noqa: E402
from security import create_access_token, hash_password  # noqa: E402


def authenticated_headers(user_id: int, nickname: str) -> dict[str, str]:
    with get_connection() as connection:
        session_id = connection.execute(
            "INSERT INTO sessions(user_id,token_hash,expires_at) VALUES(?,?,?)",
            (user_id, uuid4().hex, (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()),
        ).lastrowid
    return {"Authorization": f"Bearer {create_access_token(user_id, nickname, session_id)}"}


class LiveQuizFlowTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client_context = TestClient(app)
        cls.client = cls.client_context.__enter__()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.client_context.__exit__(None, None, None)
        for suffix in ("", "-shm", "-wal"):
            try:
                Path(f"{TEST_DATABASE}{suffix}").unlink()
            except FileNotFoundError:
                pass

    def test_catalog_search_categories_and_page_limit(self) -> None:
        prefix = "CatalogLimitUnique"
        with get_connection() as connection:
            owner_id = connection.execute(
                "INSERT INTO users(nickname,identity,identity_type,role,password_hash) VALUES(?,?,?,?,?)",
                ("CatalogOwner", "catalog-owner@example.com", "email", "organizer", hash_password("StrongPassword123!")),
            ).lastrowid
            participant_id = connection.execute(
                "INSERT INTO users(nickname,identity,identity_type,role,password_hash) VALUES(?,?,?,?,?)",
                ("CatalogParticipant", "catalog-participant@example.com", "email", "participant", hash_password("StrongPassword123!")),
            ).lastrowid
            category_id = connection.execute(
                "INSERT INTO categories(name) VALUES(?)", ("Каталог тест",)
            ).lastrowid
            for index in range(45):
                connection.execute(
                    """
                    INSERT INTO quizzes(title,description,category_id,status,created_by)
                    VALUES(?,?,?,?,?)
                    """,
                    (f"{prefix} {index:02d}", "Pagination catalog test", category_id, "published", owner_id),
                )
            connection.execute(
                "INSERT INTO quizzes(title,description,category_id,status,created_by) VALUES(?,?,?,?,?)",
                (f"{prefix} draft", "Must stay hidden", category_id, "draft", owner_id),
            )

        participant_headers = authenticated_headers(participant_id, "CatalogParticipant")
        owner_headers = authenticated_headers(owner_id, "CatalogOwner")
        first_page = self.client.get(
            "/api/catalog/quizzes",
            headers=participant_headers,
            params={"q": prefix, "categoryId": category_id, "page": 1, "pageSize": 40, "sort": "title"},
        )
        self.assertEqual(first_page.status_code, 200, first_page.text)
        self.assertEqual(first_page.json()["total"], 45)
        self.assertEqual(len(first_page.json()["items"]), 40)
        self.assertEqual(first_page.json()["totalPages"], 2)
        self.assertFalse(first_page.json()["items"][0]["canHost"])
        second_page = self.client.get(
            "/api/catalog/quizzes",
            headers=participant_headers,
            params={"q": prefix, "categoryId": category_id, "page": 2, "pageSize": 40},
        )
        self.assertEqual(len(second_page.json()["items"]), 5)
        owner_page = self.client.get(
            "/api/catalog/quizzes", headers=owner_headers, params={"q": prefix, "pageSize": 1}
        )
        self.assertTrue(owner_page.json()["items"][0]["canHost"])
        categories = self.client.get("/api/catalog/categories", headers=participant_headers)
        self.assertEqual(categories.status_code, 200, categories.text)
        category = next(item for item in categories.json() if item["id"] == category_id)
        self.assertEqual(category["quizCount"], 45)
        self.assertEqual(
            self.client.get("/api/catalog/quizzes", headers=participant_headers, params={"pageSize": 41}).status_code,
            422,
        )

    def test_complete_live_quiz_flow(self) -> None:
        register = self.client.post("/api/auth/register", json={
            "nickname": "HostTest",
            "emailOrPhone": "host@example.com",
            "password": "StrongPassword123!",
            "passwordConfirmation": "StrongPassword123!",
            "acceptedTerms": True,
        })
        self.assertEqual(register.status_code, 201, register.text)
        access_token = register.json()["accessToken"]
        host_headers = {"Authorization": f"Bearer {access_token}"}

        quiz = self.client.post("/api/quizzes", headers=host_headers, json={
            "title": "Live test",
            "description": "Integration test quiz",
            "categoryId": None,
            "coverImage": None,
            "themeColor": "#6f86b3",
            "defaultTime": 30,
            "defaultPoints": 100,
            "status": "published",
            "questions": [{
                "title": "2 + 2?",
                "type": "single",
                "image": None,
                "timeLimit": 30,
                "points": 100,
                "required": True,
                "shuffleAnswers": False,
                "fullscreenImage": False,
                "answers": [
                    {"text": "4", "isCorrect": True},
                    {"text": "5", "isCorrect": False},
                ],
            }, {
                "title": "3 + 3?",
                "type": "single",
                "image": None,
                "timeLimit": 30,
                "points": 100,
                "required": True,
                "shuffleAnswers": False,
                "fullscreenImage": False,
                "answers": [
                    {"text": "6", "isCorrect": True},
                    {"text": "7", "isCorrect": False},
                ],
            }],
        })
        self.assertEqual(quiz.status_code, 201, quiz.text)

        room = self.client.post("/api/live/rooms", headers=host_headers, json={"quizId": quiz.json()["id"]})
        self.assertEqual(room.status_code, 201, room.text)
        code = room.json()["code"]
        self.assertRegex(code, r"^\d{6}$")

        joined = self.client.post("/api/live/rooms/join", json={"code": code, "nickname": "Player"})
        self.assertEqual(joined.status_code, 201, joined.text)
        self.assertEqual(joined.json()["state"]["participant"]["nickname"], "HostTest")
        participant_token = joined.json()["participantToken"]
        participant_headers = {"X-Participant-Token": participant_token}

        with self.client.websocket_connect(f"/ws/live/{code}") as websocket:
            websocket.send_json({"role": "participant", "participantToken": participant_token})
            self.assertEqual(websocket.receive_json()["state"]["status"], "waiting")

            started = self.client.post(f"/api/live/rooms/{code}/start", headers=host_headers)
            self.assertEqual(started.status_code, 200, started.text)
            live_state = websocket.receive_json()["state"]
            self.assertEqual(live_state["status"], "active")
            self.assertNotIn("isCorrect", str(live_state))
            correct_answer_id = live_state["question"]["answers"][0]["id"]

            answered = self.client.post(
                f"/api/live/rooms/{code}/answer",
                headers=participant_headers,
                json={"answerIds": [correct_answer_id], "textAnswer": None},
            )
            self.assertEqual(answered.status_code, 201, answered.text)
            answer_state = websocket.receive_json()["state"]
            self.assertTrue(answer_state["participantAnswered"])
            self.assertEqual(answer_state["participant"]["score"], 100)
            self.assertEqual(answer_state["leaderboard"][0]["nickname"], "HostTest")

            finished = self.client.post(f"/api/live/rooms/{code}/next", headers=host_headers)
            self.assertEqual(finished.status_code, 200, finished.text)
            self.assertEqual(websocket.receive_json()["state"]["currentQuestionIndex"], 1)
            finished = self.client.post(f"/api/live/rooms/{code}/finish", headers=host_headers)
            self.assertEqual(finished.status_code, 200, finished.text)
            self.assertEqual(websocket.receive_json()["state"]["status"], "finished")

        self.assertEqual(self.client.get(f"/api/live/rooms/{code}/host", headers=host_headers).json()["status"], "finished")

        automatic_room = self.client.post("/api/live/rooms", headers=host_headers, json={"quizId": quiz.json()["id"]}).json()
        automatic_code = automatic_room["code"]
        self.assertEqual(self.client.post(f"/api/live/rooms/{automatic_code}/start", headers=host_headers).status_code, 200)
        expired = (datetime.now(timezone.utc) - timedelta(minutes=2)).isoformat()
        with get_connection() as connection:
            connection.execute("UPDATE game_sessions SET question_started_at=? WHERE room_code=?", (expired, automatic_code))
        asyncio.run(advance_expired_rooms_once())
        automatic_state = self.client.get(f"/api/live/rooms/{automatic_code}/host", headers=host_headers).json()
        self.assertEqual(automatic_state["status"], "active")
        self.assertEqual(automatic_state["currentQuestionIndex"], 1)
        with get_connection() as connection:
            connection.execute("UPDATE game_sessions SET question_started_at=? WHERE room_code=?", (expired, automatic_code))
        asyncio.run(advance_expired_rooms_once())
        self.assertEqual(self.client.get(f"/api/live/rooms/{automatic_code}/host", headers=host_headers).json()["status"], "finished")

        history = self.client.get("/api/live/history", headers=host_headers)
        self.assertEqual(history.status_code, 200, history.text)
        played_game = next(game for game in history.json() if game["code"] == code)
        self.assertEqual(played_game["participantCount"], 1)
        self.assertEqual(played_game["topScore"], 100)
        stats = self.client.get("/api/live/history/stats", headers=host_headers)
        self.assertEqual(stats.status_code, 200, stats.text)
        self.assertGreaterEqual(stats.json()["playedGames"], 2)
        self.assertEqual(stats.json()["bestScore"], 100)
        self.assertGreaterEqual(stats.json()["totalParticipants"], 1)
        details = self.client.get(f"/api/live/history/{played_game['id']}", headers=host_headers)
        self.assertEqual(details.status_code, 200, details.text)
        self.assertEqual(details.json()["leaderboard"][0]["score"], 100)
        self.assertEqual(details.json()["questionCount"], 2)

    def test_registered_group_results_and_personal_history(self) -> None:
        host = self.client.post("/api/auth/register", json={
            "nickname": "GroupHost",
            "emailOrPhone": "group-host@example.com",
            "password": "StrongPassword123!",
            "passwordConfirmation": "StrongPassword123!",
            "acceptedTerms": True,
            "role": "organizer",
        })
        self.assertEqual(host.status_code, 201, host.text)
        host_headers = {"Authorization": f"Bearer {host.json()['accessToken']}"}
        quiz = self.client.post("/api/quizzes", headers=host_headers, json={
            "title": "Group knowledge test",
            "description": "Three participant integration scenario",
            "categoryId": None,
            "coverImage": None,
            "themeColor": "#6f86b3",
            "defaultTime": 30,
            "defaultPoints": 100,
            "status": "published",
            "questions": [{
                "title": "Capital of Russia?", "type": "single", "image": None,
                "timeLimit": 30, "points": 100, "required": True,
                "shuffleAnswers": False, "fullscreenImage": False,
                "answers": [{"text": "Moscow", "isCorrect": True}, {"text": "Kazan", "isCorrect": False}],
            }, {
                "title": "Earth is a planet?", "type": "boolean", "image": None,
                "timeLimit": 30, "points": 100, "required": True,
                "shuffleAnswers": False, "fullscreenImage": False,
                "answers": [{"text": "True", "isCorrect": True}, {"text": "False", "isCorrect": False}],
            }],
        })
        self.assertEqual(quiz.status_code, 201, quiz.text)
        room = self.client.post("/api/live/rooms", headers=host_headers, json={"quizId": quiz.json()["id"]})
        self.assertEqual(room.status_code, 201, room.text)
        code = room.json()["code"]

        players: list[tuple[dict[str, str], dict[str, str]]] = []
        for index in range(3):
            account = self.client.post("/api/auth/register", json={
                "nickname": f"GroupPlayer{index + 1}",
                "emailOrPhone": f"group-player-{index + 1}@example.com",
                "password": "StrongPassword123!",
                "passwordConfirmation": "StrongPassword123!",
                "acceptedTerms": True,
                "role": "participant",
            })
            self.assertEqual(account.status_code, 201, account.text)
            account_headers = {"Authorization": f"Bearer {account.json()['accessToken']}"}
            joined = self.client.post(
                "/api/live/rooms/join", headers=account_headers,
                json={"code": code, "nickname": "Ignored guest name"},
            )
            self.assertEqual(joined.status_code, 201, joined.text)
            self.assertEqual(joined.json()["state"]["participant"]["nickname"], f"GroupPlayer{index + 1}")
            players.append((account_headers, {"X-Participant-Token": joined.json()["participantToken"]}))

        self.assertEqual(self.client.post(f"/api/live/rooms/{code}/start", headers=host_headers).status_code, 200)
        first_state = self.client.get(f"/api/live/rooms/{code}/host", headers=host_headers).json()
        first_correct = first_state["question"]["answers"][0]["id"]
        first_wrong = first_state["question"]["answers"][1]["id"]
        for index, (_, participant_headers) in enumerate(players):
            response = self.client.post(
                f"/api/live/rooms/{code}/answer", headers=participant_headers,
                json={"answerIds": [first_correct if index < 2 else first_wrong]},
            )
            self.assertEqual(response.status_code, 201, response.text)

        self.assertEqual(self.client.post(f"/api/live/rooms/{code}/next", headers=host_headers).status_code, 200)
        second_state = self.client.get(f"/api/live/rooms/{code}/host", headers=host_headers).json()
        second_correct = second_state["question"]["answers"][0]["id"]
        second_wrong = second_state["question"]["answers"][1]["id"]
        for index, (_, participant_headers) in enumerate(players):
            response = self.client.post(
                f"/api/live/rooms/{code}/answer", headers=participant_headers,
                json={"answerIds": [second_correct if index == 0 else second_wrong]},
            )
            self.assertEqual(response.status_code, 201, response.text)

        self.assertEqual(self.client.post(f"/api/live/rooms/{code}/finish", headers=host_headers).status_code, 200)
        leaderboard = self.client.get(f"/api/live/rooms/{code}/host", headers=host_headers).json()["leaderboard"]
        self.assertEqual([entry["score"] for entry in leaderboard], [200, 100, 0])
        self.assertEqual([entry["nickname"] for entry in leaderboard], ["GroupPlayer1", "GroupPlayer2", "GroupPlayer3"])

        for expected_rank, (account_headers, _) in enumerate(players, start=1):
            history = self.client.get("/api/live/participations", headers=account_headers)
            self.assertEqual(history.status_code, 200, history.text)
            played = next(item for item in history.json() if item["code"] == code)
            self.assertEqual(played["rank"], expected_rank)
            self.assertEqual(played["participantCount"], 3)
            stats = self.client.get("/api/live/participations/stats", headers=account_headers)
            self.assertEqual(stats.status_code, 200, stats.text)
            self.assertEqual(stats.json()["playedGames"], 1)
            self.assertEqual(stats.json()["bestScore"], [200, 100, 0][expected_rank - 1])
            self.assertEqual(stats.json()["totalScore"], [200, 100, 0][expected_rank - 1])
            self.assertEqual(stats.json()["answeredQuestions"], 2)
            details = self.client.get(f"/api/live/participations/{played['id']}", headers=account_headers)
            self.assertEqual(details.status_code, 200, details.text)
            self.assertEqual(len(details.json()["answers"]), 2)

        participant_forbidden = self.client.post("/api/live/rooms", headers=players[0][0], json={"quizId": quiz.json()["id"]})
        self.assertEqual(participant_forbidden.status_code, 403, participant_forbidden.text)

    def test_notification_adapters(self) -> None:
        email_config = SimpleNamespace(
            smtp_host="smtp.example.test", smtp_port=587, smtp_username="mailer",
            smtp_password="secret", smtp_from_email="no-reply@example.test",
            smtp_use_tls=True, smtp_use_ssl=False, notification_timeout=3,
            sms_webhook_url="", sms_api_key="", sms_sender="ThinkTap",
        )
        smtp_client = MagicMock()
        smtp_context = MagicMock()
        smtp_context.__enter__.return_value = smtp_client
        with patch("notifications.smtplib.SMTP", return_value=smtp_context) as smtp:
            self.assertTrue(send_reset_code("player@example.com", "email", "123456", email_config))
        smtp.assert_called_once_with("smtp.example.test", 587, timeout=3)
        smtp_client.starttls.assert_called_once()
        smtp_client.login.assert_called_once_with("mailer", "secret")
        sent_message = smtp_client.send_message.call_args.args[0]
        self.assertEqual(sent_message["To"], "player@example.com")
        self.assertIn("123456", sent_message.get_content())

        sms_config = SimpleNamespace(**{**email_config.__dict__, "smtp_host": "", "smtp_from_email": "", "sms_webhook_url": "https://sms.example.test/send", "sms_api_key": "sms-secret"})
        sms_response = MagicMock(status=202)
        sms_context = MagicMock()
        sms_context.__enter__.return_value = sms_response
        with patch("notifications.urlopen", return_value=sms_context) as urlopen:
            self.assertTrue(send_reset_code("+79990001122", "phone", "654321", sms_config))
        request = urlopen.call_args.args[0]
        self.assertEqual(request.get_header("Authorization"), "Bearer sms-secret")
        self.assertIn(b"654321", request.data)

    def test_profile_nickname_and_secondary_email(self) -> None:
        password = "StrongPassword123!"
        phone = "+79995554433"
        secondary_email = "phone-profile@example.com"
        with get_connection() as connection:
            user_id = connection.execute(
                "INSERT INTO users(nickname,identity,identity_type,role,password_hash) VALUES(?,?,?,?,?)",
                ("PhoneProfile", phone, "phone", "participant", hash_password(password)),
            ).lastrowid
            connection.execute(
                "INSERT INTO users(nickname,identity,identity_type,email,role,password_hash) VALUES(?,?,?,?,?,?)",
                ("ExistingProfile", "existing-profile@example.com", "email", "existing-profile@example.com", "organizer", hash_password(password)),
            )
        headers = authenticated_headers(user_id, "PhoneProfile")

        initial = self.client.get("/api/auth/me", headers=headers)
        self.assertEqual(initial.status_code, 200, initial.text)
        self.assertEqual(initial.json()["identityType"], "phone")
        self.assertEqual(initial.json()["phone"], phone)
        self.assertIsNone(initial.json()["email"])

        renamed = self.client.patch("/api/profile", headers=headers, json={"nickname": "NewPhoneProfile"})
        self.assertEqual(renamed.status_code, 200, renamed.text)
        self.assertEqual(renamed.json()["nickname"], "NewPhoneProfile")
        missing_password = self.client.patch("/api/profile", headers=headers, json={"email": secondary_email})
        self.assertEqual(missing_password.status_code, 422, missing_password.text)
        wrong_password = self.client.patch(
            "/api/profile", headers=headers,
            json={"email": secondary_email, "currentPassword": "WrongPassword123!"},
        )
        self.assertEqual(wrong_password.status_code, 403, wrong_password.text)
        duplicate = self.client.patch(
            "/api/profile", headers=headers,
            json={"email": "existing-profile@example.com", "currentPassword": password},
        )
        self.assertEqual(duplicate.status_code, 409, duplicate.text)
        linked = self.client.patch(
            "/api/profile", headers=headers,
            json={"email": secondary_email, "currentPassword": password},
        )
        self.assertEqual(linked.status_code, 200, linked.text)
        self.assertEqual(linked.json()["email"], secondary_email)

        login = self.client.post("/api/auth/login", json={"emailOrPhone": secondary_email, "password": password})
        self.assertEqual(login.status_code, 200, login.text)
        refreshed_profile = self.client.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {login.json()['accessToken']}"}
        )
        self.assertEqual(refreshed_profile.json()["nickname"], "NewPhoneProfile")
        self.assertEqual(refreshed_profile.json()["phone"], phone)
        self.assertEqual(refreshed_profile.json()["email"], secondary_email)

        with patch("main.create_reset_code", return_value="135790"), patch("main.send_reset_code", return_value=True) as delivery:
            recovery = self.client.post("/api/auth/forgot-password", json={"emailOrPhone": secondary_email})
        self.assertEqual(recovery.status_code, 200, recovery.text)
        delivery.assert_called_once_with(secondary_email, "email", "135790")

    def test_system_quiz_room_count_and_leaderboard(self) -> None:
        with get_connection() as connection:
            host_cursor = connection.execute(
                "INSERT INTO users(nickname,identity,identity_type,role,password_hash) VALUES(?,?,?,?,?)",
                ("SystemHost", "system-host@example.com", "email", "organizer", hash_password("StrongPassword123!")),
            )
            connection.execute("INSERT OR IGNORE INTO categories(name) VALUES('System tests')")
            category_id = connection.execute("SELECT id FROM categories WHERE name='System tests'").fetchone()["id"]
            quiz_cursor = connection.execute(
                """
                INSERT INTO quizzes(title,description,category_id,status,created_by,is_system)
                VALUES(?,?,?,?,NULL,1)
                """,
                ("System base quiz", "Available to every organizer", category_id, "published"),
            )
            question_cursor = connection.execute(
                """
                INSERT INTO questions(quiz_id,sort_order,title,type,time_limit,points,required,shuffle_answers,fullscreen_image)
                VALUES(?,?,?,?,?,?,?,?,?)
                """,
                (quiz_cursor.lastrowid, 0, "System question", "single", 30, 100, 1, 0, 0),
            )
            correct = connection.execute(
                "INSERT INTO answers(question_id,text,is_correct,sort_order) VALUES(?,?,?,?)",
                (question_cursor.lastrowid, "Correct", 1, 0),
            ).lastrowid
            connection.execute(
                "INSERT INTO answers(question_id,text,is_correct,sort_order) VALUES(?,?,?,?)",
                (question_cursor.lastrowid, "Wrong", 0, 1),
            )
            host_id = host_cursor.lastrowid
            quiz_id = quiz_cursor.lastrowid

        headers = authenticated_headers(host_id, "SystemHost")
        listed = self.client.get("/api/quizzes", headers=headers)
        self.assertEqual(listed.status_code, 200, listed.text)
        base_quiz = next(item for item in listed.json() if item["id"] == quiz_id)
        self.assertTrue(base_quiz["isSystem"])
        self.assertEqual(base_quiz["participantCount"], 0)
        details = self.client.get(f"/api/quizzes/{quiz_id}", headers=headers)
        self.assertEqual(details.status_code, 200, details.text)
        self.assertIsNone(details.json()["createdBy"])

        room = self.client.post("/api/live/rooms", headers=headers, json={"quizId": quiz_id})
        self.assertEqual(room.status_code, 201, room.text)
        code = room.json()["code"]
        self.client.cookies.delete("thinktap_refresh")
        joined = self.client.post("/api/live/rooms/join", json={"code": code, "nickname": "SystemPlayer"})
        self.assertEqual(joined.status_code, 201, joined.text)
        participant_headers = {"X-Participant-Token": joined.json()["participantToken"]}
        listed = self.client.get("/api/quizzes", headers=headers).json()
        self.assertEqual(next(item for item in listed if item["id"] == quiz_id)["participantCount"], 1)

        self.assertEqual(self.client.post(f"/api/live/rooms/{code}/start", headers=headers).status_code, 200)
        answer = self.client.post(
            f"/api/live/rooms/{code}/answer", headers=participant_headers,
            json={"answerIds": [correct]},
        )
        self.assertEqual(answer.status_code, 201, answer.text)
        self.assertEqual(self.client.post(f"/api/live/rooms/{code}/finish", headers=headers).status_code, 200)
        final_state = self.client.get(f"/api/live/rooms/{code}/host", headers=headers).json()
        self.assertEqual(final_state["participantCount"], 1)
        self.assertEqual(final_state["leaderboard"][0]["nickname"], "SystemPlayer")
        self.assertEqual(final_state["leaderboard"][0]["score"], 100)
        self.assertEqual(self.client.delete(f"/api/quizzes/{quiz_id}", headers=headers).status_code, 404)

    def test_social_follows_and_notifications(self) -> None:
        with get_connection() as connection:
            publisher_id = connection.execute(
                "INSERT INTO users(nickname,identity,identity_type,role,password_hash) VALUES(?,?,?,?,?)",
                ("SocialPublisher", "social-publisher@example.com", "email", "organizer", hash_password("StrongPassword123!")),
            ).lastrowid
            follower_id = connection.execute(
                "INSERT INTO users(nickname,identity,identity_type,role,password_hash) VALUES(?,?,?,?,?)",
                ("SocialFollower", "social-follower@example.com", "email", "participant", hash_password("StrongPassword123!")),
            ).lastrowid

        publisher_headers = authenticated_headers(publisher_id, "SocialPublisher")
        follower_headers = authenticated_headers(follower_id, "SocialFollower")

        people = self.client.get("/api/social/users?query=SocialPublisher", headers=follower_headers)
        self.assertEqual(people.status_code, 200, people.text)
        self.assertEqual(people.json()[0]["id"], publisher_id)
        followed = self.client.post(f"/api/social/users/{publisher_id}/follow", headers=follower_headers)
        self.assertEqual(followed.status_code, 201, followed.text)

        quiz_payload = {
            "title": "Social quiz",
            "description": "Notifications integration test",
            "categoryId": None,
            "coverImage": None,
            "themeColor": "#6f86b3",
            "defaultTime": 30,
            "defaultPoints": 100,
            "status": "published",
            "questions": [{
                "title": "1 + 1?",
                "type": "single",
                "image": None,
                "timeLimit": 30,
                "points": 100,
                "required": True,
                "shuffleAnswers": False,
                "fullscreenImage": False,
                "answers": [
                    {"text": "2", "isCorrect": True},
                    {"text": "3", "isCorrect": False},
                ],
            }],
        }
        quiz = self.client.post("/api/quizzes", headers=publisher_headers, json=quiz_payload)
        self.assertEqual(quiz.status_code, 201, quiz.text)
        quiz_id = quiz.json()["id"]

        follower_notifications = self.client.get("/api/notifications", headers=follower_headers)
        self.assertEqual(follower_notifications.status_code, 200, follower_notifications.text)
        publication = next(item for item in follower_notifications.json() if item["type"] == "quiz_published")
        self.assertIn("Social quiz", publication["message"])
        self.assertFalse(publication["isRead"])
        self.assertEqual(self.client.get("/api/notifications/unread-count", headers=follower_headers).json()["count"], 1)
        self.assertEqual(
            self.client.patch(f"/api/notifications/{publication['id']}/read", headers=follower_headers).status_code,
            200,
        )

        room = self.client.post("/api/live/rooms", headers=publisher_headers, json={"quizId": quiz_id})
        self.assertEqual(room.status_code, 201, room.text)
        code = room.json()["code"]
        joined = self.client.post(
            "/api/live/rooms/join",
            headers=follower_headers,
            json={"code": code, "nickname": "IgnoredName"},
        )
        self.assertEqual(joined.status_code, 201, joined.text)
        participant_headers = {"X-Participant-Token": joined.json()["participantToken"]}
        self.assertEqual(self.client.post(f"/api/live/rooms/{code}/start", headers=publisher_headers).status_code, 200)
        state = self.client.get(f"/api/live/rooms/{code}/participant", headers=participant_headers).json()
        correct_id = state["question"]["answers"][0]["id"]
        self.assertEqual(
            self.client.post(
                f"/api/live/rooms/{code}/answer",
                headers=participant_headers,
                json={"answerIds": [correct_id]},
            ).status_code,
            201,
        )
        self.assertEqual(self.client.post(f"/api/live/rooms/{code}/finish", headers=publisher_headers).status_code, 200)

        owner_notifications = self.client.get("/api/notifications", headers=publisher_headers)
        completion = next(item for item in owner_notifications.json() if item["type"] == "quiz_completed")
        self.assertIn("SocialFollower", completion["message"])
        self.assertIn("100 баллов", completion["message"])
        self.assertEqual(self.client.delete(f"/api/social/users/{publisher_id}/follow", headers=follower_headers).status_code, 204)

    def test_security_controls_and_supported_question_types(self) -> None:
        with get_connection() as connection:
            owner_id = connection.execute(
                "INSERT INTO users(nickname,identity,identity_type,role,password_hash) VALUES(?,?,?,?,?)",
                ("SecurityOwner", "security-owner@example.com", "email", "organizer", hash_password("StrongPassword123!")),
            ).lastrowid
            other_id = connection.execute(
                "INSERT INTO users(nickname,identity,identity_type,role,password_hash) VALUES(?,?,?,?,?)",
                ("SecurityOther", "security-other@example.com", "email", "organizer", hash_password("StrongPassword123!")),
            ).lastrowid
        owner_headers = authenticated_headers(owner_id, "SecurityOwner")
        other_headers = authenticated_headers(other_id, "SecurityOther")

        health = self.client.get("/api/health")
        self.assertEqual(health.headers["x-content-type-options"], "nosniff")
        self.assertEqual(health.headers["cross-origin-opener-policy"], "same-origin")
        self.assertIn("frame-ancestors 'none'", health.headers["content-security-policy"])
        self.assertEqual(self.client.get("/api/auth/me", headers={"Authorization": "Bearer invalid"}).status_code, 401)
        self.assertEqual(
            self.client.post(
                f"/api/social/users/{other_id}/follow",
                headers={**owner_headers, "Origin": "https://attacker.example"},
            ).status_code,
            403,
        )
        self.assertEqual(self.client.post(f"/api/social/users/{owner_id}/follow", headers=owner_headers).status_code, 422)

        rejected_upload = self.client.post(
            "/api/upload", headers={**owner_headers, "Content-Type": "image/png"}, content=b"not-an-image"
        )
        self.assertEqual(rejected_upload.status_code, 422, rejected_upload.text)
        accepted_upload = self.client.post(
            "/api/upload",
            headers={**owner_headers, "Content-Type": "image/png"},
            content=b"\x89PNG\r\n\x1a\nminimal-test-content",
        )
        self.assertEqual(accepted_upload.status_code, 201, accepted_upload.text)
        image_path = accepted_upload.json()["path"]

        common = {
            "image": None,
            "timeLimit": 30,
            "points": 100,
            "required": True,
            "shuffleAnswers": False,
            "fullscreenImage": False,
        }
        quiz = self.client.post("/api/quizzes", headers=owner_headers, json={
            "title": "All question types",
            "description": "Functional and authorization audit",
            "categoryId": None,
            "coverImage": image_path,
            "themeColor": "#6f86b3",
            "defaultTime": 30,
            "defaultPoints": 100,
            "status": "published",
            "questions": [
                {**common, "title": "Single", "type": "single", "image": image_path, "answers": [
                    {"text": "Correct", "isCorrect": True}, {"text": "Wrong", "isCorrect": False}
                ]},
                {**common, "title": "Multiple", "type": "multiple", "answers": [
                    {"text": "First", "isCorrect": True}, {"text": "Second", "isCorrect": True}, {"text": "Wrong", "isCorrect": False}
                ]},
                {**common, "title": "Boolean", "type": "boolean", "answers": [
                    {"text": "Верно", "isCorrect": True}, {"text": "Неверно", "isCorrect": False}
                ]},
                {**common, "title": "Text", "type": "text", "answers": [
                    {"text": "Париж", "isCorrect": True}, {"text": "Лондон", "isCorrect": False}
                ]},
            ],
        })
        self.assertEqual(quiz.status_code, 201, quiz.text)
        quiz_id = quiz.json()["id"]
        loaded = self.client.get(f"/api/quizzes/{quiz_id}", headers=owner_headers)
        self.assertEqual({item["type"] for item in loaded.json()["questions"]}, {"single", "multiple", "boolean", "text"})
        self.assertEqual(self.client.get(f"/api/quizzes/{quiz_id}", headers=other_headers).status_code, 404)
        self.assertEqual(self.client.delete(f"/api/quizzes/{quiz_id}", headers=other_headers).status_code, 404)

        self.assertEqual(self.client.post("/api/auth/logout", headers=owner_headers).status_code, 204)
        self.assertEqual(self.client.get("/api/auth/me", headers=owner_headers).status_code, 401)

    def test_z_password_recovery_delivery_and_reset(self) -> None:
        identity = "recovery-user@example.com"
        old_password = "OldStrongPassword123!"
        new_password = "NewStrongPassword456!"
        with get_connection() as connection:
            connection.execute(
                "INSERT INTO users(nickname,identity,identity_type,role,password_hash) VALUES(?,?,?,?,?)",
                ("RecoveryUser", identity, "email", "participant", hash_password(old_password)),
            )

        with patch("main.create_reset_code", return_value="246810"), patch("main.send_reset_code", return_value=True) as delivery:
            forgot = self.client.post("/api/auth/forgot-password", json={"emailOrPhone": identity})
        self.assertEqual(forgot.status_code, 200, forgot.text)
        delivery.assert_called_once_with(identity, "email", "246810")
        self.assertNotIn("246810", forgot.text)

        verify = self.client.post("/api/auth/verify-code", json={"emailOrPhone": identity, "code": "246810"})
        self.assertEqual(verify.status_code, 200, verify.text)
        reset = self.client.post("/api/auth/reset-password", json={
            "newPassword": new_password,
            "passwordConfirmation": new_password,
        })
        self.assertEqual(reset.status_code, 200, reset.text)
        old_login = self.client.post("/api/auth/login", json={"emailOrPhone": identity, "password": old_password})
        self.assertEqual(old_login.status_code, 401, old_login.text)
        new_login = self.client.post("/api/auth/login", json={"emailOrPhone": identity, "password": new_password})
        self.assertEqual(new_login.status_code, 200, new_login.text)

        with patch("main.send_reset_code") as delivery:
            hidden = self.client.post("/api/auth/forgot-password", json={"emailOrPhone": "missing@example.com"})
        self.assertEqual(hidden.status_code, 200, hidden.text)
        delivery.assert_not_called()


if __name__ == "__main__":
    unittest.main()
