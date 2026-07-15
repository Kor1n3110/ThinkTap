from __future__ import annotations

import re
from pathlib import Path
from typing import Callable, Literal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, Field, StrictBool, model_validator

from database import get_connection
from rate_limit import rate_limiter
from social import notify_quiz_published

UPLOAD_DIR = Path(__file__).resolve().parent / "data" / "uploads"
ALLOWED_IMAGES = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp"}
MAX_IMAGE_BYTES = 5 * 1024 * 1024


def _valid_image(content: bytes, suffix: str) -> bool:
    if suffix == ".png":
        return content.startswith(b"\x89PNG\r\n\x1a\n")
    if suffix == ".jpg":
        return content.startswith(b"\xff\xd8\xff")
    return len(content) >= 12 and content.startswith(b"RIFF") and content[8:12] == b"WEBP"


class AnswerInput(BaseModel):
    id: int | None = None
    text: str = Field(min_length=1, max_length=500)
    isCorrect: StrictBool = False


class QuestionInput(BaseModel):
    id: int | None = None
    title: str = Field(min_length=1, max_length=2000)
    type: Literal["text", "single", "multiple", "boolean"] = "single"
    image: str | None = Field(default=None, max_length=300)
    timeLimit: int = Field(default=30, ge=5, le=600)
    points: int = Field(default=100, ge=0, le=100000)
    required: StrictBool = True
    shuffleAnswers: StrictBool = False
    fullscreenImage: StrictBool = False
    answers: list[AnswerInput] = Field(min_length=2, max_length=50)

    @model_validator(mode="after")
    def validate_answers(self):
        if any(not answer.text.strip() for answer in self.answers):
            raise ValueError("Вариант ответа не может быть пустым")
        correct = sum(answer.isCorrect for answer in self.answers)
        if correct < 1:
            raise ValueError("Выберите хотя бы один правильный ответ")
        if self.type in {"single", "boolean", "text"} and correct != 1:
            raise ValueError("Для этого типа вопроса нужен один правильный ответ")
        if self.type == "boolean" and len(self.answers) != 2:
            raise ValueError("Для типа Верно/Неверно требуется два ответа")
        return self


class QuizInput(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=4000)
    categoryId: int | None = None
    newCategory: str | None = Field(default=None, max_length=80)
    coverImage: str | None = Field(default=None, max_length=300)
    themeColor: str = Field(default="#6f86b3", pattern=r"^#[0-9a-fA-F]{6}$")
    defaultTime: int = Field(default=30, ge=5, le=600)
    defaultPoints: int = Field(default=100, ge=0, le=100000)
    status: Literal["draft", "published"] = "draft"
    questions: list[QuestionInput] = Field(min_length=1, max_length=1000)


def _owner(request: Request, current_user: Callable):
    user = current_user(request)
    if not user:
        raise HTTPException(401, "Требуется вход")
    if user["role"] != "organizer":
        raise HTTPException(403, "Создание и управление квизами доступно организаторам")
    return user


def _quiz(connection, quiz_id: int, owner_id: int, *, include_system: bool = True):
    access_clause = "(q.created_by=? OR q.is_system=1)" if include_system else "q.created_by=? AND q.is_system=0"
    quiz = connection.execute(
        f"SELECT q.*, c.name category_name FROM quizzes q LEFT JOIN categories c ON c.id=q.category_id WHERE q.id=? AND {access_clause}",
        (quiz_id, owner_id),
    ).fetchone()
    if not quiz:
        raise HTTPException(404, "Квиз не найден")
    questions = connection.execute("SELECT * FROM questions WHERE quiz_id=? ORDER BY sort_order", (quiz_id,)).fetchall()
    result = dict(quiz)
    result["categoryId"], result["categoryName"], result["coverImage"], result["themeColor"] = result.pop("category_id"), result.pop("category_name"), result.pop("cover_image"), result.pop("theme_color")
    result["defaultTime"], result["defaultPoints"], result["createdBy"] = result.pop("default_time"), result.pop("default_points"), result.pop("created_by")
    result["isSystem"] = bool(result.pop("is_system"))
    result["createdAt"], result["updatedAt"] = result.pop("created_at"), result.pop("updated_at")
    result["questions"] = []
    for row in questions:
        q = dict(row)
        answers = [dict(answer) for answer in connection.execute("SELECT * FROM answers WHERE question_id=? ORDER BY sort_order", (q["id"],))]
        result["questions"].append({"id": q["id"], "title": q["title"], "type": q["type"], "image": q["image"], "timeLimit": q["time_limit"], "points": q["points"], "required": bool(q["required"]), "shuffleAnswers": bool(q["shuffle_answers"]), "fullscreenImage": bool(q["fullscreen_image"]), "order": q["sort_order"], "answers": [{"id": a["id"], "text": a["text"], "isCorrect": bool(a["is_correct"]), "order": a["sort_order"]} for a in answers]})
    return result


def _category(connection, payload: QuizInput):
    if payload.newCategory and payload.newCategory.strip():
        name = payload.newCategory.strip()
        connection.execute("INSERT OR IGNORE INTO categories(name) VALUES (?)", (name,))
        return connection.execute("SELECT id FROM categories WHERE name=? COLLATE NOCASE", (name,)).fetchone()["id"]
    return payload.categoryId


def _replace_questions(connection, quiz_id: int, questions: list[QuestionInput]):
    connection.execute("DELETE FROM questions WHERE quiz_id=?", (quiz_id,))
    for order, question in enumerate(questions):
        cursor = connection.execute("""INSERT INTO questions(quiz_id,sort_order,title,type,image,time_limit,points,required,shuffle_answers,fullscreen_image) VALUES(?,?,?,?,?,?,?,?,?,?)""", (quiz_id, order, question.title.strip(), question.type, question.image, question.timeLimit, question.points, int(question.required), int(question.shuffleAnswers), int(question.fullscreenImage)))
        for answer_order, answer in enumerate(question.answers):
            connection.execute("INSERT INTO answers(question_id,text,is_correct,sort_order) VALUES(?,?,?,?)", (cursor.lastrowid, answer.text.strip(), int(answer.isCorrect), answer_order))


def create_router(current_user: Callable) -> APIRouter:
    router = APIRouter(prefix="/api", tags=["quizzes"])

    @router.get("/catalog/categories")
    def catalog_categories(request: Request):
        user = current_user(request)
        if not user:
            raise HTTPException(401, "Требуется вход")
        with get_connection() as connection:
            rows = connection.execute(
                """
                SELECT categories.id,categories.name,count(quizzes.id) quizCount
                FROM categories
                JOIN quizzes ON quizzes.category_id=categories.id
                             AND quizzes.status='published'
                GROUP BY categories.id,categories.name
                ORDER BY categories.name COLLATE NOCASE
                """
            ).fetchall()
            return [dict(row) for row in rows]

    @router.get("/catalog/quizzes")
    def catalog_quizzes(
        request: Request,
        q: str = Query(default="", max_length=120),
        categoryId: int | None = Query(default=None, gt=0),
        page: int = Query(default=1, ge=1, le=100000),
        pageSize: int = Query(default=40, ge=1, le=40),
        sort: Literal["newest", "popular", "questions", "title"] = "newest",
    ):
        user = current_user(request)
        if not user:
            raise HTTPException(401, "Требуется вход")
        search = q.strip()
        escaped = search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        filters = ["quizzes.status='published'", "(?='' OR quizzes.title LIKE ? ESCAPE '\\' COLLATE NOCASE)"]
        params: list[object] = [search, pattern]
        if categoryId is not None:
            filters.append("quizzes.category_id=?")
            params.append(categoryId)
        where = " AND ".join(filters)
        order_by = {
            "newest": "quizzes.updated_at DESC,quizzes.id DESC",
            "popular": "participantCount DESC,quizzes.updated_at DESC",
            "questions": "questionCount DESC,quizzes.updated_at DESC",
            "title": "quizzes.title COLLATE NOCASE,quizzes.id DESC",
        }[sort]
        offset = (page - 1) * pageSize
        with get_connection() as connection:
            total = connection.execute(
                f"SELECT count(*) count FROM quizzes WHERE {where}",
                params,
            ).fetchone()["count"]
            rows = connection.execute(
                f"""
                SELECT quizzes.id,quizzes.title,quizzes.description,
                       quizzes.cover_image coverImage,quizzes.theme_color themeColor,
                       quizzes.updated_at updatedAt,quizzes.is_system isSystem,
                       categories.id categoryId,categories.name categoryName,
                       coalesce(users.nickname,'ThinkTap') authorName,
                       (SELECT count(*) FROM questions
                        WHERE quiz_id=quizzes.id) questionCount,
                       (SELECT count(*) FROM game_participants
                        JOIN game_sessions ON game_sessions.id=game_participants.session_id
                        WHERE game_sessions.quiz_id=quizzes.id
                          AND game_sessions.status='finished') participantCount
                FROM quizzes
                LEFT JOIN categories ON categories.id=quizzes.category_id
                LEFT JOIN users ON users.id=quizzes.created_by
                WHERE {where}
                ORDER BY {order_by}
                LIMIT ? OFFSET ?
                """,
                [*params, pageSize, offset],
            ).fetchall()
            items = [{
                **dict(row),
                "isSystem": bool(row["isSystem"]),
                "canHost": user["role"] == "organizer",
            } for row in rows]
            return {
                "items": items,
                "total": total,
                "page": page,
                "pageSize": pageSize,
                "totalPages": max(1, (total + pageSize - 1) // pageSize),
            }

    @router.get("/categories")
    def categories(request: Request):
        _owner(request, current_user)
        with get_connection() as connection:
            return [dict(row) for row in connection.execute("SELECT id,name,created_at createdAt FROM categories ORDER BY name")]

    @router.get("/quizzes")
    def list_quizzes(request: Request):
        user = _owner(request, current_user)
        with get_connection() as connection:
            rows = connection.execute(
                """
                SELECT q.id,q.title,q.description,q.cover_image coverImage,q.status,
                       q.updated_at updatedAt,q.is_system isSystem,c.name categoryName,
                       (SELECT count(*) FROM questions WHERE quiz_id=q.id) questionCount,
                       (SELECT count(*) FROM game_participants gp
                        JOIN game_sessions gs ON gs.id=gp.session_id
                        WHERE gs.quiz_id=q.id AND gs.host_user_id=?
                          AND gs.status IN ('waiting','active')) participantCount
                FROM quizzes q LEFT JOIN categories c ON c.id=q.category_id
                WHERE q.created_by=? OR q.is_system=1
                ORDER BY q.is_system DESC,q.updated_at DESC
                """,
                (user["id"], user["id"]),
            ).fetchall()
            return [{**dict(row), "isSystem": bool(row["isSystem"])} for row in rows]

    @router.get("/quizzes/{quiz_id}")
    def get_quiz(quiz_id: int, request: Request):
        user = _owner(request, current_user)
        with get_connection() as connection: return _quiz(connection, quiz_id, user["id"])

    @router.post("/quizzes", status_code=201)
    def create_quiz(payload: QuizInput, request: Request):
        user = _owner(request, current_user)
        rate_limiter.check(f"quiz:create:user:{user['id']}", limit=30, window_seconds=3600)
        with get_connection() as connection:
            category_id = _category(connection, payload)
            cursor = connection.execute("""INSERT INTO quizzes(title,description,category_id,cover_image,theme_color,default_time,default_points,status,created_by) VALUES(?,?,?,?,?,?,?,?,?)""", (payload.title.strip(), payload.description.strip(), category_id, payload.coverImage, payload.themeColor, payload.defaultTime, payload.defaultPoints, payload.status, user["id"]))
            _replace_questions(connection, cursor.lastrowid, payload.questions)
            if payload.status == "published":
                notify_quiz_published(
                    connection,
                    quiz_id=cursor.lastrowid,
                    author_id=user["id"],
                    author_name=user["nickname"],
                    quiz_title=payload.title.strip(),
                )
            return _quiz(connection, cursor.lastrowid, user["id"])

    @router.put("/quizzes/{quiz_id}")
    def update_quiz(quiz_id: int, payload: QuizInput, request: Request):
        user = _owner(request, current_user)
        rate_limiter.check(f"quiz:update:user:{user['id']}", limit=600, window_seconds=3600)
        with get_connection() as connection:
            existing = _quiz(connection, quiz_id, user["id"], include_system=False)
            category_id = _category(connection, payload)
            connection.execute("""UPDATE quizzes SET title=?,description=?,category_id=?,cover_image=?,theme_color=?,default_time=?,default_points=?,status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?""", (payload.title.strip(), payload.description.strip(), category_id, payload.coverImage, payload.themeColor, payload.defaultTime, payload.defaultPoints, payload.status, quiz_id))
            _replace_questions(connection, quiz_id, payload.questions)
            if existing["status"] != "published" and payload.status == "published":
                notify_quiz_published(
                    connection,
                    quiz_id=quiz_id,
                    author_id=user["id"],
                    author_name=user["nickname"],
                    quiz_title=payload.title.strip(),
                )
            return _quiz(connection, quiz_id, user["id"])

    @router.delete("/quizzes/{quiz_id}", status_code=204)
    def delete_quiz(quiz_id: int, request: Request):
        user = _owner(request, current_user)
        rate_limiter.check(f"quiz:delete:user:{user['id']}", limit=60, window_seconds=3600)
        with get_connection() as connection:
            result = connection.execute("DELETE FROM quizzes WHERE id=? AND created_by=?", (quiz_id, user["id"]))
            if not result.rowcount: raise HTTPException(404, "Квиз не найден")

    @router.post("/questions", status_code=201)
    def create_question(quizId: int, payload: QuestionInput, request: Request):
        user = _owner(request, current_user)
        with get_connection() as connection:
            _quiz(connection, quizId, user["id"], include_system=False)
            order = connection.execute("SELECT count(*) count FROM questions WHERE quiz_id=?", (quizId,)).fetchone()["count"]
            cursor = connection.execute("INSERT INTO questions(quiz_id,sort_order,title,type,image,time_limit,points,required,shuffle_answers,fullscreen_image) VALUES(?,?,?,?,?,?,?,?,?,?)", (quizId,order,payload.title,payload.type,payload.image,payload.timeLimit,payload.points,int(payload.required),int(payload.shuffleAnswers),int(payload.fullscreenImage)))
            for index, answer in enumerate(payload.answers): connection.execute("INSERT INTO answers(question_id,text,is_correct,sort_order) VALUES(?,?,?,?)", (cursor.lastrowid,answer.text,int(answer.isCorrect),index))
            return {"id": cursor.lastrowid}

    @router.put("/questions/{question_id}")
    def update_question(question_id: int, payload: QuestionInput, request: Request):
        user = _owner(request, current_user)
        with get_connection() as connection:
            row = connection.execute("SELECT q.quiz_id FROM questions q JOIN quizzes z ON z.id=q.quiz_id WHERE q.id=? AND z.created_by=?", (question_id,user["id"])).fetchone()
            if not row: raise HTTPException(404,"Вопрос не найден")
            connection.execute("UPDATE questions SET title=?,type=?,image=?,time_limit=?,points=?,required=?,shuffle_answers=?,fullscreen_image=?,updated_at=CURRENT_TIMESTAMP WHERE id=?", (payload.title,payload.type,payload.image,payload.timeLimit,payload.points,int(payload.required),int(payload.shuffleAnswers),int(payload.fullscreenImage),question_id))
            connection.execute("DELETE FROM answers WHERE question_id=?", (question_id,))
            for index, answer in enumerate(payload.answers): connection.execute("INSERT INTO answers(question_id,text,is_correct,sort_order) VALUES(?,?,?,?)", (question_id,answer.text,int(answer.isCorrect),index))
            return {"id": question_id}

    @router.delete("/questions/{question_id}", status_code=204)
    def delete_question(question_id: int, request: Request):
        user = _owner(request, current_user)
        with get_connection() as connection:
            result = connection.execute("DELETE FROM questions WHERE id=? AND quiz_id IN (SELECT id FROM quizzes WHERE created_by=?)", (question_id,user["id"]))
            if not result.rowcount: raise HTTPException(404,"Вопрос не найден")

    @router.post("/upload", status_code=201)
    async def upload(request: Request):
        user = _owner(request, current_user)
        rate_limiter.check(f"quiz:upload:user:{user['id']}", limit=60, window_seconds=3600)
        suffix = ALLOWED_IMAGES.get((request.headers.get("content-type") or "").split(";", 1)[0])
        if not suffix: raise HTTPException(415,"Поддерживаются PNG, JPG, JPEG и WEBP")
        content = await request.body()
        if len(content) > MAX_IMAGE_BYTES: raise HTTPException(413,"Изображение больше 5 МБ")
        if not content: raise HTTPException(422,"Пустой файл")
        if not _valid_image(content, suffix): raise HTTPException(422,"Содержимое файла не соответствует формату изображения")
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        filename = f"{uuid4().hex}{suffix}"
        (UPLOAD_DIR / filename).write_bytes(content)
        return {"path": f"/uploads/{filename}"}

    return router
