from database import DATABASE_PATH, get_connection, initialize_database


if __name__ == "__main__":
    initialize_database()
    with get_connection() as connection:
        foreign_keys = connection.execute("PRAGMA foreign_keys").fetchone()[0]
        secure_delete = connection.execute("PRAGMA secure_delete").fetchone()[0]
        integrity = connection.execute("PRAGMA integrity_check").fetchone()[0]
        tables = [
            row["name"]
            for row in connection.execute(
                "SELECT name FROM sqlite_master "
                "WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
            )
        ]
    print(f"Database: {DATABASE_PATH}")
    print(f"Tables: {', '.join(tables)}")
    print(f"Foreign keys: {foreign_keys}")
    print(f"Secure delete: {secure_delete}")
    print(f"Integrity: {integrity}")
