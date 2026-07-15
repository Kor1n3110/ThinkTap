from __future__ import annotations

import asyncio
import json
import secrets
import sqlite3
from datetime import datetime, timezone
from typing import Callable, Literal

from fastapi import APIRouter, FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field, field_validator

from config import settings
from database import get_connection
from rate_limit import rate_limiter
from security import decode_access_token, hash_secret
from social import notify_quiz_completed


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


class CreateRoomRequest(BaseModel):
    quizId: int = Field(gt=0)


class JoinRoomRequest(BaseModel):
    code: str = Field(pattern=r"^\d{6}$")
    nickname: str = Field(min_length=2, max_length=32, pattern=r"^[\w .-]+$")

    @field_validator("nickname")
    @classmethod
    def normalize_nickname(cls, value: str) -> str:
        return " ".join(value.strip().split())


class AnswerRequest(BaseModel):
    answerIds: list[int] = Field(default_factory=list, max_length=50)
    textAnswer: str | None = Field(default=None, max_length=500)


def _owner(request: Request, current_user: Callable) -> sqlite3.Row:
    user = current_user(request)
    if not user:
        raise HTTPException(401, "Требуется вход")
    if user["role"] != "organizer":
        raise HTTPException(403, "Управление игрой доступно организаторам")
    return user


def _session(connection: sqlite3.Connection, code: str) -> sqlite3.Row:
    row = connection.execute(
        """
        SELECT game_sessions.*, quizzes.title quiz_title, quizzes.cover_image,
               (SELECT count(*) FROM questions WHERE quiz_id=game_sessions.quiz_id) question_count
        FROM game_sessions JOIN quizzes ON quizzes.id=game_sessions.quiz_id
        WHERE game_sessions.room_code=?
        """,
        (code,),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Комната не найдена")
    return row


def _host_session(connection: sqlite3.Connection, code: str, user_id: int) -> sqlite3.Row:
    row = _session(connection, code)
    if row["host_user_id"] != user_id:
        raise HTTPException(403, "Нет доступа к этой комнате")
    return row


def _participant(connection: sqlite3.Connection, code: str, token: str | None) -> sqlite3.Row:
    if not token:
        raise HTTPException(401, "Сессия участника не найдена")
    row = connection.execute(
        """
        SELECT game_participants.* FROM game_participants
        JOIN game_sessions ON game_sessions.id=game_participants.session_id
        WHERE game_sessions.room_code=? AND game_participants.token_hash=?
        """,
        (code, hash_secret(token)),
    ).fetchone()
    if not row:
        raise HTTPException(401, "Сессия участника недействительна")
    return row


def _leaderboard(connection: sqlite3.Connection, session_id: int) -> list[dict[str, object]]:
    rows = connection.execute(
        """
        SELECT id,nickname,score,answered_count answeredCount
        FROM game_participants WHERE session_id=?
        ORDER BY score DESC, answered_count DESC, joined_at ASC
        """,
        (session_id,),
    ).fetchall()
    return [
        {"id": row["id"], "rank": index + 1, "nickname": row["nickname"], "score": row["score"], "answeredCount": row["answeredCount"]}
        for index, row in enumerate(rows)
    ]


def _public_question(connection: sqlite3.Connection, session: sqlite3.Row) -> dict[str, object] | None:
    if session["status"] != "active" or session["current_question_order"] < 0:
        return None
    question = connection.execute(
        "SELECT * FROM questions WHERE quiz_id=? AND sort_order=?",
        (session["quiz_id"], session["current_question_order"]),
    ).fetchone()
    if not question:
        return None
    answers = connection.execute(
        "SELECT id,text,sort_order FROM answers WHERE question_id=? ORDER BY sort_order",
        (question["id"],),
    ).fetchall()
    return {
        "id": question["id"],
        "title": question["title"],
        "type": question["type"],
        "image": question["image"],
        "timeLimit": question["time_limit"],
        "points": question["points"],
        "order": question["sort_order"],
        "answers": [{"id": answer["id"], "text": answer["text"], "order": answer["sort_order"]} for answer in answers],
    }


def _room_state(connection: sqlite3.Connection, session: sqlite3.Row, participant_id: int | None = None) -> dict[str, object]:
    question = _public_question(connection, session)
    participant_count = connection.execute(
        "SELECT count(*) count FROM game_participants WHERE session_id=?", (session["id"],)
    ).fetchone()["count"]
    answered_current = 0
    participant_answered = False
    if question:
        answered_current = connection.execute(
            "SELECT count(*) count FROM game_answers WHERE session_id=? AND question_id=?",
            (session["id"], question["id"]),
        ).fetchone()["count"]
        if participant_id:
            participant_answered = bool(connection.execute(
                "SELECT 1 FROM game_answers WHERE session_id=? AND participant_id=? AND question_id=?",
                (session["id"], participant_id, question["id"]),
            ).fetchone())
    state: dict[str, object] = {
        "code": session["room_code"],
        "status": session["status"],
        "quizId": session["quiz_id"],
        "quizTitle": session["quiz_title"],
        "coverImage": session["cover_image"],
        "questionCount": session["question_count"],
        "currentQuestionIndex": session["current_question_order"],
        "questionStartedAt": session["question_started_at"],
        "question": question,
        "participantCount": participant_count,
        "answeredCurrent": answered_current,
        "leaderboard": _leaderboard(connection, session["id"]),
    }
    if participant_id:
        state["participantAnswered"] = participant_answered
        participant_row = connection.execute(
            "SELECT id,nickname,score,answered_count FROM game_participants WHERE id=?", (participant_id,)
        ).fetchone()
        if participant_row:
            state["participant"] = {
                "id": participant_row["id"], "nickname": participant_row["nickname"],
                "score": participant_row["score"], "answeredCount": participant_row["answered_count"],
            }
    return state


class LiveHub:
    def __init__(self) -> None:
        self.connections: dict[str, set[WebSocket]] = {}
        self.participant_ids: dict[WebSocket, int | None] = {}

    async def add(self, code: str, websocket: WebSocket, participant_id: int | None) -> None:
        self.connections.setdefault(code, set()).add(websocket)
        self.participant_ids[websocket] = participant_id

    def remove(self, code: str, websocket: WebSocket) -> None:
        self.connections.get(code, set()).discard(websocket)
        self.participant_ids.pop(websocket, None)
        if not self.connections.get(code):
            self.connections.pop(code, None)

    async def broadcast(self, code: str) -> None:
        sockets = list(self.connections.get(code, set()))
        if not sockets:
            return
        stale: list[WebSocket] = []
        for websocket in sockets:
            try:
                with get_connection() as connection:
                    session = _session(connection, code)
                    state = _room_state(connection, session, self.participant_ids.get(websocket))
                await websocket.send_json({"type": "state", "state": state})
            except Exception:
                stale.append(websocket)
        for websocket in stale:
            self.remove(code, websocket)


hub = LiveHub()


async def advance_expired_rooms_once() -> list[str]:
    """Advance every active room whose current question timer has expired."""
    changed_codes: list[str] = []
    now = datetime.now(timezone.utc)
    with get_connection() as connection:
        rooms = connection.execute(
            """
            SELECT game_sessions.id,game_sessions.room_code,game_sessions.current_question_order,
                   game_sessions.question_started_at,questions.time_limit,
                   (SELECT count(*) FROM questions WHERE quiz_id=game_sessions.quiz_id) question_count
            FROM game_sessions
            JOIN questions ON questions.quiz_id=game_sessions.quiz_id
                          AND questions.sort_order=game_sessions.current_question_order
            WHERE game_sessions.status='active' AND game_sessions.question_started_at IS NOT NULL
            """
        ).fetchall()
        for room in rooms:
            try:
                started_at = datetime.fromisoformat(room["question_started_at"])
                if started_at.tzinfo is None:
                    started_at = started_at.replace(tzinfo=timezone.utc)
            except (TypeError, ValueError):
                continue
            if (now - started_at).total_seconds() < room["time_limit"]:
                continue

            next_order = room["current_question_order"] + 1
            if next_order >= room["question_count"]:
                cursor = connection.execute(
                    """
                    UPDATE game_sessions SET status='finished',finished_at=?
                    WHERE id=? AND status='active' AND current_question_order=? AND question_started_at=?
                    """,
                    (_now(), room["id"], room["current_question_order"], room["question_started_at"]),
                )
            else:
                cursor = connection.execute(
                    """
                    UPDATE game_sessions SET current_question_order=?,question_started_at=?
                    WHERE id=? AND status='active' AND current_question_order=? AND question_started_at=?
                    """,
                    (next_order, _now(), room["id"], room["current_question_order"], room["question_started_at"]),
                )
            if cursor.rowcount:
                if next_order >= room["question_count"]:
                    notify_quiz_completed(connection, room["id"])
                changed_codes.append(room["room_code"])

    for code in changed_codes:
        await hub.broadcast(code)
    return changed_codes


async def live_timer_loop() -> None:
    while True:
        try:
            await asyncio.sleep(0.5)
            await advance_expired_rooms_once()
        except asyncio.CancelledError:
            raise
        except Exception:
            # A temporary database error must not permanently stop timers for all rooms.
            await asyncio.sleep(1)


def create_live_router(current_user: Callable) -> APIRouter:
    router = APIRouter(prefix="/api/live", tags=["live-quizzes"])

    @router.post("/rooms", status_code=201)
    async def create_room(payload: CreateRoomRequest, request: Request):
        user = _owner(request, current_user)
        rate_limiter.check(f"live:create:user:{user['id']}", limit=20, window_seconds=3600)
        with get_connection() as connection:
            quiz = connection.execute(
                "SELECT id,status FROM quizzes WHERE id=? AND status='published'",
                (payload.quizId,),
            ).fetchone()
            if not quiz:
                raise HTTPException(404, "Квиз не найден")
            if quiz["status"] != "published":
                raise HTTPException(409, "Сначала опубликуйте квиз")
            question_count = connection.execute(
                "SELECT count(*) count FROM questions WHERE quiz_id=?", (payload.quizId,)
            ).fetchone()["count"]
            if not question_count:
                raise HTTPException(409, "В квизе нет вопросов")
            for _ in range(20):
                code = f"{secrets.randbelow(1_000_000):06d}"
                try:
                    cursor = connection.execute(
                        "INSERT INTO game_sessions(quiz_id,host_user_id,room_code) VALUES(?,?,?)",
                        (payload.quizId, user["id"], code),
                    )
                    break
                except sqlite3.IntegrityError:
                    continue
            else:
                raise HTTPException(503, "Не удалось создать код комнаты")
            session = _session(connection, code)
            state = _room_state(connection, session)
        return state

    @router.post("/rooms/join", status_code=201)
    async def join_room(payload: JoinRoomRequest, request: Request):
        rate_limiter.check(f"live:join:ip:{_client_ip(request)}", limit=30, window_seconds=60)
        account = current_user(request)
        # An authenticated participant always enters under the name stored in
        # their profile. The nickname from the request is only used for guests.
        account_id = account["id"] if account else None
        nickname = account["nickname"] if account else payload.nickname
        token = secrets.token_urlsafe(32)
        with get_connection() as connection:
            session = _session(connection, payload.code)
            if session["status"] == "finished":
                raise HTTPException(409, "Игра уже завершена")
            existing = None
            if account_id:
                existing = connection.execute(
                    "SELECT id FROM game_participants WHERE session_id=? AND user_id=?",
                    (session["id"], account_id),
                ).fetchone()
            try:
                if existing:
                    connection.execute(
                        "UPDATE game_participants SET nickname=?,token_hash=? WHERE id=?",
                        (nickname, hash_secret(token), existing["id"]),
                    )
                    participant_id = existing["id"]
                else:
                    cursor = connection.execute(
                        "INSERT INTO game_participants(session_id,user_id,nickname,token_hash) VALUES(?,?,?,?)",
                        (session["id"], account_id, nickname, hash_secret(token)),
                    )
                    participant_id = cursor.lastrowid
            except sqlite3.IntegrityError as error:
                raise HTTPException(409, "Это имя уже занято в комнате") from error
            session = _session(connection, payload.code)
            state = _room_state(connection, session, participant_id)
        await hub.broadcast(payload.code)
        return {"participantToken": token, "state": state}

    @router.get("/rooms/{code}/host")
    def host_state(code: str, request: Request):
        user = _owner(request, current_user)
        with get_connection() as connection:
            session = _host_session(connection, code, user["id"])
            return _room_state(connection, session)

    @router.get("/rooms/{code}/participant")
    def participant_state(code: str, request: Request):
        with get_connection() as connection:
            participant = _participant(connection, code, request.headers.get("x-participant-token"))
            session = _session(connection, code)
            return _room_state(connection, session, participant["id"])

    @router.post("/rooms/{code}/start")
    async def start_room(code: str, request: Request):
        user = _owner(request, current_user)
        with get_connection() as connection:
            session = _host_session(connection, code, user["id"])
            if session["status"] != "waiting":
                raise HTTPException(409, "Игра уже запущена или завершена")
            connection.execute(
                "UPDATE game_sessions SET status='active',current_question_order=0,started_at=?,question_started_at=? WHERE id=?",
                (_now(), _now(), session["id"]),
            )
        await hub.broadcast(code)
        return {"status": "active"}

    @router.post("/rooms/{code}/next")
    async def next_question(code: str, request: Request):
        user = _owner(request, current_user)
        with get_connection() as connection:
            session = _host_session(connection, code, user["id"])
            if session["status"] != "active":
                raise HTTPException(409, "Игра не запущена")
            next_order = session["current_question_order"] + 1
            if next_order >= session["question_count"]:
                connection.execute(
                    "UPDATE game_sessions SET status='finished',finished_at=? WHERE id=?", (_now(), session["id"])
                )
                notify_quiz_completed(connection, session["id"])
            else:
                connection.execute(
                    "UPDATE game_sessions SET current_question_order=?,question_started_at=? WHERE id=?",
                    (next_order, _now(), session["id"]),
                )
        await hub.broadcast(code)
        return {"status": "ok"}

    @router.post("/rooms/{code}/finish")
    async def finish_room(code: str, request: Request):
        user = _owner(request, current_user)
        with get_connection() as connection:
            session = _host_session(connection, code, user["id"])
            if session["status"] == "finished":
                return {"status": "finished"}
            connection.execute(
                "UPDATE game_sessions SET status='finished',finished_at=? WHERE id=?", (_now(), session["id"])
            )
            notify_quiz_completed(connection, session["id"])
        await hub.broadcast(code)
        return {"status": "finished"}

    @router.post("/rooms/{code}/answer", status_code=201)
    async def submit_answer(code: str, payload: AnswerRequest, request: Request):
        with get_connection() as connection:
            participant = _participant(connection, code, request.headers.get("x-participant-token"))
            rate_limiter.check(f"live:answer:participant:{participant['id']}", limit=120, window_seconds=60)
            session = _session(connection, code)
            if session["status"] != "active":
                raise HTTPException(409, "Сейчас ответы не принимаются")
            question = connection.execute(
                "SELECT * FROM questions WHERE quiz_id=? AND sort_order=?",
                (session["quiz_id"], session["current_question_order"]),
            ).fetchone()
            if not question:
                raise HTTPException(409, "Текущий вопрос не найден")
            if connection.execute(
                "SELECT 1 FROM game_answers WHERE session_id=? AND participant_id=? AND question_id=?",
                (session["id"], participant["id"], question["id"]),
            ).fetchone():
                raise HTTPException(409, "Ответ на этот вопрос уже принят")

            available = connection.execute(
                "SELECT id,text,is_correct FROM answers WHERE question_id=?", (question["id"],)
            ).fetchall()
            available_ids = {row["id"] for row in available}
            selected_ids = set(payload.answerIds)
            if not selected_ids.issubset(available_ids):
                raise HTTPException(422, "Некорректный вариант ответа")
            if question["type"] == "text":
                value = (payload.textAnswer or "").strip().casefold()
                if not value:
                    raise HTTPException(422, "Введите ответ")
                expected = {row["text"].strip().casefold() for row in available if row["is_correct"]}
                is_correct = value in expected
                selected_ids = set()
            else:
                if not selected_ids:
                    raise HTTPException(422, "Выберите ответ")
                if question["type"] in {"single", "boolean"} and len(selected_ids) != 1:
                    raise HTTPException(422, "Можно выбрать только один ответ")
                correct_ids = {row["id"] for row in available if row["is_correct"]}
                is_correct = selected_ids == correct_ids

            response_ms = 0
            if session["question_started_at"]:
                started = datetime.fromisoformat(session["question_started_at"])
                response_ms = max(0, int((datetime.now(timezone.utc) - started).total_seconds() * 1000))
                if response_ms > (question["time_limit"] + 5) * 1000:
                    raise HTTPException(409, "Время на ответ истекло")
            points = question["points"] if is_correct else 0
            try:
                connection.execute(
                    """
                    INSERT INTO game_answers(session_id,participant_id,question_id,selected_answer_ids,text_answer,is_correct,points_awarded,response_ms)
                    VALUES(?,?,?,?,?,?,?,?)
                    """,
                    (session["id"], participant["id"], question["id"], json.dumps(sorted(selected_ids)), payload.textAnswer, int(is_correct), points, response_ms),
                )
            except sqlite3.IntegrityError as error:
                raise HTTPException(409, "Ответ уже принят") from error
            connection.execute(
                "UPDATE game_participants SET score=score+?,answered_count=answered_count+1 WHERE id=?",
                (points, participant["id"]),
            )
        await hub.broadcast(code)
        return {"accepted": True}

    @router.get("/history")
    def game_history(request: Request):
        user = _owner(request, current_user)
        with get_connection() as connection:
            rows = connection.execute(
                """
                SELECT game_sessions.id,game_sessions.room_code code,game_sessions.status,
                       game_sessions.created_at createdAt,game_sessions.started_at startedAt,
                       game_sessions.finished_at finishedAt,quizzes.title quizTitle,
                       (SELECT count(*) FROM game_participants WHERE session_id=game_sessions.id) participantCount,
                       (SELECT max(score) FROM game_participants WHERE session_id=game_sessions.id) topScore
                FROM game_sessions JOIN quizzes ON quizzes.id=game_sessions.quiz_id
                WHERE game_sessions.host_user_id=? ORDER BY game_sessions.created_at DESC LIMIT 100
                """,
                (user["id"],),
            ).fetchall()
            return [dict(row) for row in rows]

    @router.get("/history/stats")
    def game_history_stats(request: Request):
        """Return exact organizer statistics without the history list limit."""
        user = _owner(request, current_user)
        with get_connection() as connection:
            row = connection.execute(
                """
                SELECT
                    count(*) FILTER (WHERE game_sessions.status='finished') playedGames,
                    count(*) FILTER (WHERE game_sessions.status IN ('waiting','active')) activeGames,
                    coalesce(sum(
                        CASE WHEN game_sessions.status='finished' THEN
                            (SELECT count(*) FROM game_participants
                             WHERE session_id=game_sessions.id)
                        ELSE 0 END
                    ),0) totalParticipants,
                    coalesce(max(
                        CASE WHEN game_sessions.status='finished' THEN
                            (SELECT max(score) FROM game_participants
                             WHERE session_id=game_sessions.id)
                        ELSE NULL END
                    ),0) bestScore
                FROM game_sessions
                WHERE game_sessions.host_user_id=?
                """,
                (user["id"],),
            ).fetchone()
            return dict(row)

    @router.get("/history/{session_id}")
    def game_history_details(session_id: int, request: Request):
        """Return one organizer-owned game with its final/current leaderboard."""
        user = _owner(request, current_user)
        with get_connection() as connection:
            session = connection.execute(
                """
                SELECT game_sessions.id,game_sessions.room_code code,game_sessions.status,
                       game_sessions.created_at createdAt,game_sessions.started_at startedAt,
                       game_sessions.finished_at finishedAt,quizzes.title quizTitle,
                       (SELECT count(*) FROM game_participants
                        WHERE session_id=game_sessions.id) participantCount,
                       coalesce((SELECT max(score) FROM game_participants
                                 WHERE session_id=game_sessions.id),0) topScore,
                       (SELECT count(*) FROM questions
                        WHERE quiz_id=game_sessions.quiz_id) questionCount,
                       coalesce((SELECT sum(points) FROM questions
                                 WHERE quiz_id=game_sessions.quiz_id),0) maxScore
                FROM game_sessions
                JOIN quizzes ON quizzes.id=game_sessions.quiz_id
                WHERE game_sessions.id=? AND game_sessions.host_user_id=?
                """,
                (session_id, user["id"]),
            ).fetchone()
            if not session:
                raise HTTPException(404, "Игра не найдена")
            result = dict(session)
            result["leaderboard"] = _leaderboard(connection, session_id)
            return result

    @router.get("/participations/stats")
    def participation_history_stats(request: Request):
        """Return exact personal participation statistics for the signed-in user."""
        user = current_user(request)
        if not user:
            raise HTTPException(401, "Требуется вход")
        with get_connection() as connection:
            row = connection.execute(
                """
                SELECT
                    count(*) FILTER (WHERE game_sessions.status='finished') playedGames,
                    coalesce(max(CASE WHEN game_sessions.status='finished'
                                      THEN game_participants.score END),0) bestScore,
                    coalesce(sum(CASE WHEN game_sessions.status='finished'
                                      THEN game_participants.score ELSE 0 END),0) totalScore,
                    coalesce(sum(CASE WHEN game_sessions.status='finished'
                                      THEN game_participants.answered_count ELSE 0 END),0) answeredQuestions
                FROM game_participants
                JOIN game_sessions ON game_sessions.id=game_participants.session_id
                WHERE game_participants.user_id=?
                """,
                (user["id"],),
            ).fetchone()
            return dict(row)

    @router.get("/participations")
    def participation_history(request: Request):
        user = current_user(request)
        if not user:
            raise HTTPException(401, "Требуется вход")
        with get_connection() as connection:
            rows = connection.execute(
                """
                SELECT game_participants.id,game_sessions.room_code code,game_sessions.status,
                       game_sessions.started_at startedAt,game_sessions.finished_at finishedAt,
                       game_participants.joined_at joinedAt,game_participants.score,
                       game_participants.answered_count answeredCount,quizzes.title quizTitle,
                       (SELECT count(*) FROM game_participants all_players
                        WHERE all_players.session_id=game_sessions.id) participantCount,
                       (SELECT count(*) + 1 FROM game_participants better
                        WHERE better.session_id=game_sessions.id
                          AND (better.score > game_participants.score OR
                               (better.score = game_participants.score AND
                                (better.answered_count > game_participants.answered_count OR
                                 (better.answered_count = game_participants.answered_count AND
                                  better.joined_at < game_participants.joined_at))))) rank,
                       (SELECT count(*) FROM questions WHERE quiz_id=game_sessions.quiz_id) questionCount,
                       (SELECT coalesce(sum(points),0) FROM questions
                        WHERE quiz_id=game_sessions.quiz_id) maxScore
                FROM game_participants
                JOIN game_sessions ON game_sessions.id=game_participants.session_id
                JOIN quizzes ON quizzes.id=game_sessions.quiz_id
                WHERE game_participants.user_id=?
                ORDER BY game_participants.joined_at DESC LIMIT 100
                """,
                (user["id"],),
            ).fetchall()
            return [dict(row) for row in rows]

    @router.get("/participations/{participant_id}")
    def participation_details(participant_id: int, request: Request):
        user = current_user(request)
        if not user:
            raise HTTPException(401, "Требуется вход")
        with get_connection() as connection:
            participant = connection.execute(
                """
                SELECT game_participants.id,game_participants.score,
                       game_participants.answered_count answeredCount,game_sessions.status,
                       game_sessions.room_code code,game_sessions.finished_at finishedAt,
                       game_sessions.id sessionId,quizzes.id quizId,quizzes.title quizTitle
                FROM game_participants
                JOIN game_sessions ON game_sessions.id=game_participants.session_id
                JOIN quizzes ON quizzes.id=game_sessions.quiz_id
                WHERE game_participants.id=? AND game_participants.user_id=?
                """,
                (participant_id, user["id"]),
            ).fetchone()
            if not participant:
                raise HTTPException(404, "Результат участия не найден")
            if participant["status"] != "finished":
                raise HTTPException(409, "Подробные результаты доступны после завершения игры")
            answers = connection.execute(
                """
                SELECT questions.sort_order questionOrder,questions.title question,
                       questions.points,max(game_answers.points_awarded) pointsAwarded,
                       max(game_answers.is_correct) isCorrect,max(game_answers.response_ms) responseMs,
                       max(game_answers.text_answer) textAnswer,
                       max(game_answers.selected_answer_ids) selectedAnswerIds
                FROM questions
                LEFT JOIN game_answers ON game_answers.question_id=questions.id
                     AND game_answers.participant_id=? AND game_answers.session_id=?
                WHERE questions.quiz_id=?
                GROUP BY questions.id ORDER BY questions.sort_order
                """,
                (participant_id, participant["sessionId"], participant["quizId"]),
            ).fetchall()
            result = dict(participant)
            result["answers"] = [dict(row) for row in answers]
            return result

    return router


def register_live_websocket(app: FastAPI) -> None:
    timer_task: asyncio.Task[None] | None = None

    @app.on_event("startup")
    async def start_live_timer() -> None:
        nonlocal timer_task
        timer_task = asyncio.create_task(live_timer_loop(), name="thinktap-live-timer")

    @app.on_event("shutdown")
    async def stop_live_timer() -> None:
        if timer_task:
            timer_task.cancel()
            try:
                await timer_task
            except asyncio.CancelledError:
                pass

    @app.websocket("/ws/live/{code}")
    async def live_socket(websocket: WebSocket, code: str):
        try:
            rate_limiter.check(
                f"live:websocket:ip:{websocket.client.host if websocket.client else 'unknown'}",
                limit=60,
                window_seconds=60,
            )
        except HTTPException:
            await websocket.close(code=4429)
            return
        origin = websocket.headers.get("origin")
        if origin and origin not in settings.allowed_origins:
            await websocket.close(code=4403)
            return
        await websocket.accept()
        participant_id: int | None = None
        try:
            auth = await asyncio.wait_for(websocket.receive_json(), timeout=10)
            role: Literal["host", "participant"] = auth.get("role")
            with get_connection() as connection:
                session = _session(connection, code)
                if role == "host":
                    payload = decode_access_token(str(auth.get("accessToken", "")))
                    if not payload or int(str(payload["sub"])) != session["host_user_id"]:
                        await websocket.close(code=4401)
                        return
                    auth_session = connection.execute(
                        """
                        SELECT expires_at FROM sessions
                        WHERE id=? AND user_id=? AND revoked_at IS NULL
                        """,
                        (int(payload["sid"]), int(str(payload["sub"]))),
                    ).fetchone()
                    if not auth_session or datetime.fromisoformat(auth_session["expires_at"]) <= datetime.now(timezone.utc):
                        await websocket.close(code=4401)
                        return
                elif role == "participant":
                    participant = _participant(connection, code, str(auth.get("participantToken", "")))
                    participant_id = participant["id"]
                else:
                    await websocket.close(code=4401)
                    return
                state = _room_state(connection, session, participant_id)
            await hub.add(code, websocket, participant_id)
            await websocket.send_json({"type": "state", "state": state})
            while True:
                message = await websocket.receive_text()
                if message == "ping":
                    await websocket.send_text("pong")
        except (WebSocketDisconnect, asyncio.TimeoutError, HTTPException, ValueError, KeyError):
            pass
        finally:
            hub.remove(code, websocket)
