from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from typing import Iterator

from config import settings

DATABASE_PATH = settings.database_path
SYSTEM_QUIZ_TITLES = (
    "Знаток автомобилей",
    "Планеты Солнечной системы",
    "Удивительные животные",
    "Основы программирования",
    "Интернет и кибербезопасность",
    "История IT и технологий",
    "Футбольные правила",
    "Легенды мирового футбола",
)


SCHEMA = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nickname TEXT NOT NULL UNIQUE COLLATE NOCASE,
    identity TEXT NOT NULL UNIQUE COLLATE NOCASE,
    identity_type TEXT NOT NULL CHECK (identity_type IN ('email', 'phone')),
    email TEXT COLLATE NOCASE,
    role TEXT NOT NULL DEFAULT 'organizer' CHECK (role IN ('organizer', 'participant')),
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS app_metadata (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS password_reset_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_reset_codes_user
ON password_reset_codes(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_reset_tokens_user
ON password_reset_tokens(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS follows (
    follower_id INTEGER NOT NULL,
    followed_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(follower_id, followed_id),
    CHECK(follower_id <> followed_id),
    FOREIGN KEY(follower_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(followed_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_follows_followed
ON follows(followed_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('quiz_published','quiz_completed')),
    actor_user_id INTEGER,
    quiz_id INTEGER,
    message TEXT NOT NULL,
    event_key TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0 CHECK(is_read IN (0,1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(actor_user_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY(quiz_id) REFERENCES quizzes(id) ON DELETE SET NULL,
    UNIQUE(user_id, event_key)
);

CREATE INDEX IF NOT EXISTS idx_notifications_user
ON notifications(user_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS quizzes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category_id INTEGER,
    cover_image TEXT,
    theme_color TEXT NOT NULL DEFAULT '#6f86b3',
    default_time INTEGER NOT NULL DEFAULT 30 CHECK(default_time BETWEEN 5 AND 600),
    default_points INTEGER NOT NULL DEFAULT 100 CHECK(default_points BETWEEN 0 AND 100000),
    status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')),
    created_by INTEGER,
    is_system INTEGER NOT NULL DEFAULT 0 CHECK(is_system IN (0,1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(category_id) REFERENCES categories(id) ON DELETE SET NULL,
    FOREIGN KEY(created_by) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_quizzes_owner ON quizzes(created_by, updated_at DESC);

CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quiz_id INTEGER NOT NULL,
    sort_order INTEGER NOT NULL,
    title TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('text','single','multiple','boolean')),
    image TEXT,
    time_limit INTEGER NOT NULL CHECK(time_limit BETWEEN 5 AND 600),
    points INTEGER NOT NULL CHECK(points BETWEEN 0 AND 100000),
    required INTEGER NOT NULL DEFAULT 1,
    shuffle_answers INTEGER NOT NULL DEFAULT 0,
    fullscreen_image INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE,
    UNIQUE(quiz_id, sort_order)
);

CREATE INDEX IF NOT EXISTS idx_questions_quiz ON questions(quiz_id, sort_order);

CREATE TABLE IF NOT EXISTS answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question_id INTEGER NOT NULL,
    text TEXT NOT NULL,
    is_correct INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL,
    FOREIGN KEY(question_id) REFERENCES questions(id) ON DELETE CASCADE,
    UNIQUE(question_id, sort_order)
);

CREATE TABLE IF NOT EXISTS game_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quiz_id INTEGER NOT NULL,
    host_user_id INTEGER NOT NULL,
    room_code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','active','finished')),
    current_question_order INTEGER NOT NULL DEFAULT -1,
    question_started_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    started_at TEXT,
    finished_at TEXT,
    FOREIGN KEY(quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE,
    FOREIGN KEY(host_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_game_sessions_host
ON game_sessions(host_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_game_sessions_quiz
ON game_sessions(quiz_id, created_at DESC);

CREATE TABLE IF NOT EXISTS game_participants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    user_id INTEGER,
    nickname TEXT NOT NULL COLLATE NOCASE,
    token_hash TEXT NOT NULL UNIQUE,
    score INTEGER NOT NULL DEFAULT 0,
    answered_count INTEGER NOT NULL DEFAULT 0,
    joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(session_id) REFERENCES game_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE(session_id, nickname)
);

CREATE INDEX IF NOT EXISTS idx_game_participants_session
ON game_participants(session_id, score DESC, joined_at);

CREATE TABLE IF NOT EXISTS game_answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    participant_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    selected_answer_ids TEXT NOT NULL DEFAULT '[]',
    text_answer TEXT,
    is_correct INTEGER NOT NULL DEFAULT 0,
    points_awarded INTEGER NOT NULL DEFAULT 0,
    response_ms INTEGER NOT NULL DEFAULT 0,
    answered_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(session_id) REFERENCES game_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY(participant_id) REFERENCES game_participants(id) ON DELETE CASCADE,
    FOREIGN KEY(question_id) REFERENCES questions(id) ON DELETE CASCADE,
    UNIQUE(session_id, participant_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_game_answers_session_question
ON game_answers(session_id, question_id);

INSERT OR IGNORE INTO categories(name) VALUES ('История'),('IT'),('Математика'),('Музыка'),('Фильмы'),('Спорт'),('Другое');
"""


def _migrate_quizzes_table(connection: sqlite3.Connection) -> None:
    columns = {row[1]: row for row in connection.execute("PRAGMA table_info(quizzes)")}
    if not columns or ("is_system" in columns and not columns["created_by"][3]):
        return
    has_is_system = "is_system" in columns
    connection.commit()
    connection.execute("PRAGMA foreign_keys = OFF")
    try:
        connection.execute("BEGIN IMMEDIATE")
        connection.execute(
            """
            CREATE TABLE quizzes_migration (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                category_id INTEGER,
                cover_image TEXT,
                theme_color TEXT NOT NULL DEFAULT '#6f86b3',
                default_time INTEGER NOT NULL DEFAULT 30 CHECK(default_time BETWEEN 5 AND 600),
                default_points INTEGER NOT NULL DEFAULT 100 CHECK(default_points BETWEEN 0 AND 100000),
                status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')),
                created_by INTEGER,
                is_system INTEGER NOT NULL DEFAULT 0 CHECK(is_system IN (0,1)),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(category_id) REFERENCES categories(id) ON DELETE SET NULL,
                FOREIGN KEY(created_by) REFERENCES users(id) ON DELETE CASCADE
            )
            """
        )
        system_expression = "is_system" if has_is_system else "0"
        connection.execute(
            f"""
            INSERT INTO quizzes_migration(
                id,title,description,category_id,cover_image,theme_color,default_time,
                default_points,status,created_by,is_system,created_at,updated_at
            )
            SELECT id,title,description,category_id,cover_image,theme_color,default_time,
                   default_points,status,created_by,{system_expression},created_at,updated_at
            FROM quizzes
            """
        )
        connection.execute("DROP TABLE quizzes")
        connection.execute("ALTER TABLE quizzes_migration RENAME TO quizzes")
        connection.execute("CREATE INDEX idx_quizzes_owner ON quizzes(created_by, updated_at DESC)")
        connection.execute("CREATE INDEX idx_quizzes_system ON quizzes(is_system, title)")
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.execute("PRAGMA foreign_keys = ON")
    violations = connection.execute("PRAGMA foreign_key_check").fetchall()
    if violations:
        raise RuntimeError(f"Foreign key violations after quizzes migration: {violations!r}")


def initialize_database() -> None:
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DATABASE_PATH) as connection:
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA secure_delete = ON")
        connection.execute("PRAGMA journal_mode = WAL")
        connection.executescript(SCHEMA)
        _migrate_quizzes_table(connection)
        connection.execute("CREATE INDEX IF NOT EXISTS idx_quizzes_system ON quizzes(is_system, title)")
        columns = {row[1] for row in connection.execute("PRAGMA table_info(password_reset_codes)")}
        if "attempt_count" not in columns:
            connection.execute("ALTER TABLE password_reset_codes ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0")
        user_columns = {row[1] for row in connection.execute("PRAGMA table_info(users)")}
        if "email" not in user_columns:
            connection.execute("ALTER TABLE users ADD COLUMN email TEXT COLLATE NOCASE")
        connection.execute(
            "UPDATE users SET email=lower(identity) WHERE identity_type='email' AND email IS NULL"
        )
        connection.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL"
        )
        if "role" not in user_columns:
            connection.execute(
                "ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'organizer' "
                "CHECK (role IN ('organizer', 'participant'))"
            )
        participant_columns = {row[1] for row in connection.execute("PRAGMA table_info(game_participants)")}
        if "user_id" not in participant_columns:
            connection.execute(
                "ALTER TABLE game_participants ADD COLUMN user_id INTEGER "
                "REFERENCES users(id) ON DELETE SET NULL"
            )
        connection.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_game_participants_session_user "
            "ON game_participants(session_id, user_id) WHERE user_id IS NOT NULL"
        )
        system_migration = connection.execute(
            "SELECT 1 FROM app_metadata WHERE key='system_quizzes_v1'"
        ).fetchone()
        if not system_migration:
            placeholders = ",".join("?" for _ in SYSTEM_QUIZ_TITLES)
            connection.execute(
                f"""
                UPDATE quizzes SET created_by=NULL,is_system=1,status='published'
                WHERE is_system=0 AND title IN ({placeholders})
                  AND (SELECT count(*) FROM questions WHERE quiz_id=quizzes.id)=8
                """,
                SYSTEM_QUIZ_TITLES,
            )
            connection.execute(
                "INSERT INTO app_metadata(key,value) VALUES('system_quizzes_v1','complete')"
            )
    try:
        os.chmod(DATABASE_PATH, 0o600)
    except OSError:
        pass


@contextmanager
def get_connection() -> Iterator[sqlite3.Connection]:
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA secure_delete = ON")
    connection.execute("PRAGMA busy_timeout = 5000")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
