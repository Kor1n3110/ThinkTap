from __future__ import annotations

import sqlite3
from typing import Callable

from fastapi import APIRouter, HTTPException, Query, Request, Response

from database import get_connection
from rate_limit import rate_limiter


def _authenticated_user(request: Request, current_user: Callable) -> sqlite3.Row:
    user = current_user(request)
    if not user:
        raise HTTPException(401, "Требуется вход")
    return user


def notify_quiz_published(
    connection: sqlite3.Connection,
    *,
    quiz_id: int,
    author_id: int,
    author_name: str,
    quiz_title: str,
) -> None:
    """Create one durable notification for every current follower."""
    connection.execute(
        """
        INSERT OR IGNORE INTO notifications(
            user_id,type,actor_user_id,quiz_id,message,event_key
        )
        SELECT follower_id,'quiz_published',?,?,?,?
        FROM follows WHERE followed_id=?
        """,
        (
            author_id,
            quiz_id,
            f"{author_name} опубликовал новый квиз «{quiz_title}».",
            f"quiz_published:{quiz_id}",
            author_id,
        ),
    )


def notify_quiz_completed(connection: sqlite3.Connection, session_id: int) -> None:
    """Notify the quiz author once for every participant who actually answered."""
    rows = connection.execute(
        """
        SELECT quizzes.created_by owner_id,quizzes.id quiz_id,quizzes.title quiz_title,
               game_participants.id participant_id,game_participants.user_id actor_user_id,
               game_participants.nickname,game_participants.score
        FROM game_sessions
        JOIN quizzes ON quizzes.id=game_sessions.quiz_id
        JOIN game_participants ON game_participants.session_id=game_sessions.id
        WHERE game_sessions.id=? AND quizzes.created_by IS NOT NULL
          AND game_participants.answered_count > 0
        """,
        (session_id,),
    ).fetchall()
    for row in rows:
        if row["actor_user_id"] == row["owner_id"]:
            continue
        connection.execute(
            """
            INSERT OR IGNORE INTO notifications(
                user_id,type,actor_user_id,quiz_id,message,event_key
            ) VALUES(?,?,?,?,?,?)
            """,
            (
                row["owner_id"],
                "quiz_completed",
                row["actor_user_id"],
                row["quiz_id"],
                f"{row['nickname']} прошёл ваш квиз «{row['quiz_title']}» и набрал {row['score']} баллов.",
                f"quiz_completed:{session_id}:{row['participant_id']}",
            ),
        )


def create_social_router(current_user: Callable) -> APIRouter:
    router = APIRouter(prefix="/api", tags=["social"])

    @router.get("/social/users")
    def list_users(
        request: Request,
        query: str = Query(default="", max_length=40),
        limit: int = Query(default=50, ge=1, le=100),
    ):
        user = _authenticated_user(request, current_user)
        rate_limiter.check(f"social:list:user:{user['id']}", limit=120, window_seconds=60)
        escaped = query.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        with get_connection() as connection:
            rows = connection.execute(
                """
                SELECT users.id,users.nickname,users.role,
                       EXISTS(SELECT 1 FROM follows
                              WHERE follower_id=? AND followed_id=users.id) isFollowing,
                       (SELECT count(*) FROM follows WHERE followed_id=users.id) followerCount,
                       (SELECT count(*) FROM quizzes
                        WHERE created_by=users.id AND status='published') publishedQuizCount
                FROM users
                WHERE users.id<>? AND users.nickname LIKE ? ESCAPE '\\'
                ORDER BY isFollowing DESC,users.nickname COLLATE NOCASE
                LIMIT ?
                """,
                (user["id"], user["id"], f"%{escaped}%", limit),
            ).fetchall()
            return [
                {
                    **dict(row),
                    "isFollowing": bool(row["isFollowing"]),
                }
                for row in rows
            ]

    @router.get("/social/stats")
    def social_stats(request: Request):
        user = _authenticated_user(request, current_user)
        with get_connection() as connection:
            row = connection.execute(
                """
                SELECT (SELECT count(*) FROM follows WHERE follower_id=?) followingCount,
                       (SELECT count(*) FROM follows WHERE followed_id=?) followerCount
                """,
                (user["id"], user["id"]),
            ).fetchone()
            return dict(row)

    @router.post("/social/users/{followed_id}/follow", status_code=201)
    def follow_user(followed_id: int, request: Request):
        user = _authenticated_user(request, current_user)
        rate_limiter.check(f"social:follow:user:{user['id']}", limit=120, window_seconds=3600)
        if followed_id == user["id"]:
            raise HTTPException(422, "Нельзя подписаться на себя")
        with get_connection() as connection:
            if not connection.execute("SELECT 1 FROM users WHERE id=?", (followed_id,)).fetchone():
                raise HTTPException(404, "Пользователь не найден")
            connection.execute(
                "INSERT OR IGNORE INTO follows(follower_id,followed_id) VALUES(?,?)",
                (user["id"], followed_id),
            )
        return {"following": True}

    @router.delete("/social/users/{followed_id}/follow", status_code=204)
    def unfollow_user(followed_id: int, request: Request):
        user = _authenticated_user(request, current_user)
        rate_limiter.check(f"social:follow:user:{user['id']}", limit=120, window_seconds=3600)
        with get_connection() as connection:
            connection.execute(
                "DELETE FROM follows WHERE follower_id=? AND followed_id=?",
                (user["id"], followed_id),
            )
        return Response(status_code=204)

    @router.get("/notifications")
    def list_notifications(
        request: Request,
        limit: int = Query(default=50, ge=1, le=100),
    ):
        user = _authenticated_user(request, current_user)
        rate_limiter.check(f"notifications:list:user:{user['id']}", limit=120, window_seconds=60)
        with get_connection() as connection:
            rows = connection.execute(
                """
                SELECT notifications.id,notifications.type,notifications.message,
                       notifications.is_read isRead,notifications.created_at createdAt,
                       notifications.quiz_id quizId,users.nickname actorNickname
                FROM notifications
                LEFT JOIN users ON users.id=notifications.actor_user_id
                WHERE notifications.user_id=?
                ORDER BY notifications.created_at DESC,notifications.id DESC
                LIMIT ?
                """,
                (user["id"], limit),
            ).fetchall()
            return [{**dict(row), "isRead": bool(row["isRead"])} for row in rows]

    @router.get("/notifications/unread-count")
    def unread_count(request: Request):
        user = _authenticated_user(request, current_user)
        with get_connection() as connection:
            count = connection.execute(
                "SELECT count(*) count FROM notifications WHERE user_id=? AND is_read=0",
                (user["id"],),
            ).fetchone()["count"]
        return {"count": count}

    @router.patch("/notifications/{notification_id}/read")
    def mark_notification_read(notification_id: int, request: Request):
        user = _authenticated_user(request, current_user)
        with get_connection() as connection:
            result = connection.execute(
                "UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?",
                (notification_id, user["id"]),
            )
            if not result.rowcount:
                raise HTTPException(404, "Уведомление не найдено")
        return {"isRead": True}

    @router.post("/notifications/read-all")
    def mark_all_notifications_read(request: Request):
        user = _authenticated_user(request, current_user)
        with get_connection() as connection:
            result = connection.execute(
                "UPDATE notifications SET is_read=1 WHERE user_id=? AND is_read=0",
                (user["id"],),
            )
        return {"updated": result.rowcount}

    return router
