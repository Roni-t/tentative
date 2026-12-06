import sqlite3
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import declarative_base, sessionmaker
from app.config import settings

connect_args = {}
if settings.DATABASE_URL.startswith("sqlite"):
    connect_args["check_same_thread"] = False

engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    echo=False
)


@event.listens_for(Engine, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record):
    if isinstance(dbapi_connection, sqlite3.Connection):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# Columns added after a table already existed. create_all() only makes missing tables, so on a database
# that is already deployed these are added here instead of requiring a reset. Each is (table, column, DDL).
ADDED_COLUMNS = [
    ("users", "host_alerts_opt_in", "BOOLEAN NOT NULL DEFAULT 0"),
    ("invitees", "host_updates_opt_in", "BOOLEAN NOT NULL DEFAULT 0"),
    ("notifications", "status", "VARCHAR(16) NOT NULL DEFAULT 'sent'"),
]


def add_missing_columns(bind=None) -> list:
    """Add any column in ADDED_COLUMNS that an existing table lacks. Returns what was added."""
    from sqlalchemy import inspect, text

    bind = bind or engine
    inspector = inspect(bind)
    added = []
    with bind.begin() as conn:
        for table, column, ddl in ADDED_COLUMNS:
            if not inspector.has_table(table):
                continue
            if column in {c["name"] for c in inspector.get_columns(table)}:
                continue
            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}"))
            added.append(f"{table}.{column}")
    return added
