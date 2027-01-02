import os
from sqlmodel import SQLModel, create_engine, Session
from sqlalchemy.pool import NullPool
from app.config import IS_PRODUCTION, ON_VERCEL

if IS_PRODUCTION:
    DATABASE_URL = os.getenv("DATABASE_URL", "")
    # SQLAlchemy 2.1 usa psycopg (v3) di default per postgresql://; noi installiamo psycopg2.
    for prefix in ("postgresql://", "postgres://"):
        if DATABASE_URL.startswith(prefix):
            DATABASE_URL = "postgresql+psycopg2://" + DATABASE_URL[len(prefix):]
            break
    if ON_VERCEL:
        # Serverless: niente pool locale, ci pensa il pooler di Supabase (porta 6543).
        engine = create_engine(
            DATABASE_URL,
            poolclass=NullPool,
            connect_args={"sslmode": "require"}
        )
    else:
        engine = create_engine(
            DATABASE_URL,
            pool_size=5,
            max_overflow=2,
            pool_timeout=30,
            pool_recycle=1800,
            connect_args={"sslmode": "require"}
        )
else:
    DATABASE_URL = "sqlite:///database.db"
    engine = create_engine(
        DATABASE_URL,
        echo=True,
        connect_args={"check_same_thread": False}
    )


def create_db_and_tables():
    SQLModel.metadata.create_all(engine)


def migrate_db():
    """Additive schema migrations — safe to run on every startup (errors are silenced)."""
    from sqlalchemy import text
    migrations = [
        "ALTER TABLE userpath ADD COLUMN distance REAL",
        "ALTER TABLE userpath ADD COLUMN elevation_gain REAL",
        "ALTER TABLE teamevent ADD COLUMN path_id INTEGER REFERENCES userpath(id)",
        "ALTER TABLE userpath ADD COLUMN gpx_url TEXT",
        'ALTER TABLE "user" ADD COLUMN garmin_mfa_state TEXT',
        "ALTER TABLE activity ADD COLUMN source VARCHAR NOT NULL DEFAULT 'garmin'",
        "ALTER TABLE activity ADD COLUMN external_id VARCHAR",
        "ALTER TABLE activity ADD COLUMN duration FLOAT",
        "ALTER TABLE activity ADD COLUMN avg_hr FLOAT",
        "ALTER TABLE activity ADD COLUMN max_hr FLOAT",
        "CREATE UNIQUE INDEX IF NOT EXISTS ux_activity_user_source_external ON activity (user_id, source, external_id)",
        # Le attività Apple non hanno garmin_id. SQLite non supporta questa modifica:
        # in locale, con un database.db già esistente, va ricreato il file.
        "ALTER TABLE activity ALTER COLUMN garmin_id DROP NOT NULL",
        'ALTER TABLE "user" ADD COLUMN last_seen_at TIMESTAMP',
        "ALTER TABLE activitystream ADD COLUMN metrics JSONB",
    ]
    with engine.connect() as conn:
        for sql in migrations:
            try:
                conn.execute(text(sql))
                conn.commit()
            except Exception:
                # column already exists; su Postgres serve il rollback,
                # altrimenti le migrazioni successive falliscono tutte
                conn.rollback()


def get_session():
    with Session(engine) as session:
        yield session
