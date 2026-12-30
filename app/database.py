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
