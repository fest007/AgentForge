from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql+asyncpg://agentforge:agentforge123@localhost:5432/agentforge"
    redis_url: str = "redis://localhost:6379"
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"
    embedding_model: str = "text-embedding-3-small"
    web_bff_url: str = "http://localhost:3000"

    class Config:
        env_file = "../.env"


settings = Settings()
