from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.auth import router as auth_router
from app.api.routes.bulk_files import router as bulk_files_router
from app.api.routes.files import router as files_router
from app.api.routes.folders import router as folders_router
from app.api.routes.shares import files_router as file_shares_router
from app.api.routes.shares import router as shares_router
from app.api.routes.storage import router as storage_router
from app.api.routes.starred import router as starred_router
from app.api.routes.direct_shares import router as direct_shares_router
from app.core.config import settings
from app.database.session import check_database_connection


app = FastAPI(
    title="CloudVault API",
    description="Secure personal cloud storage platform",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_base_url.rstrip("/")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router, prefix="/api/v1")
app.include_router(bulk_files_router, prefix="/api/v1")
app.include_router(files_router, prefix="/api/v1")
app.include_router(file_shares_router, prefix="/api/v1")
app.include_router(shares_router, prefix="/api/v1")
app.include_router(folders_router, prefix="/api/v1")
app.include_router(storage_router, prefix="/api/v1")
app.include_router(starred_router, prefix="/api/v1")
app.include_router(direct_shares_router, prefix="/api/v1")


@app.get("/")
def root():
    return {
        "application": "CloudVault",
        "message": "CloudVault API is running",
        "version": "1.0.0",
    }


@app.get("/api/v1/health")
def health():
    return {
        "status": "healthy",
        "service": "cloudvault-api",
    }


@app.get("/api/v1/health/database")
def database_health():
    try:
        check_database_connection()
        return {
            "status": "healthy",
            "database": "connected",
        }
    except Exception:
        return {
            "status": "unavailable",
            "database": "disconnected",
        }
