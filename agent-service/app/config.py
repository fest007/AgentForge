from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # 数据库与缓存
    # 使用 AGENT_DATABASE_URL 避免与 web/.env 中 Prisma 的 DATABASE_URL 冲突
    # Prisma 需要 postgresql://，SQLAlchemy async 需要 postgresql+asyncpg://
    agent_database_url: str = "postgresql+asyncpg://agentforge:agentforge123@localhost:5432/agentforge"
    redis_url: str = "redis://localhost:6379"

    # LLM 配置
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"

    # Embedding 配置
    embedding_model: str = "text-embedding-3-small"
    embedding_dimension: int = 1536  # text-embedding-3-small 默认 1536，3-large 为 3072

    # 向量存储配置
    vector_store_type: str = "chroma"  # chroma | qdrant
    chroma_persist_dir: str = "./data/chroma"
    qdrant_url: str = "http://localhost:6333"
    qdrant_api_key: str = ""

    # Rerank 配置（可选二阶段精排）
    rerank_enabled: bool = False
    rerank_model: str = "BAAI/bge-reranker-base"
    rerank_provider: str = "local"  # local | http
    rerank_api_url: str = ""
    rerank_api_key: str = ""

    # 文档上传配置
    upload_dir: str = "./data/uploads"
    max_upload_size_mb: int = 50

    # Web BFF 地址
    web_bff_url: str = "http://localhost:3000"

    class Config:
        env_file = "../.env"
        # 允许大小写不敏感的环境变量名映射
        case_sensitive = False


settings = Settings()
