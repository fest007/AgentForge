"""
Checkpointer 模块
使用 langgraph-checkpoint-postgres 实现 ReAct Agent 的短期记忆。
Checkpointer 将每轮对话的 messages 持久化到 PostgreSQL，
通过 thread_id 标识同一会话，自动恢复多轮上下文。
"""
from psycopg_pool import AsyncConnectionPool
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

from app.config import settings


def _get_postgres_conn_string() -> str:
    """将 SQLAlchemy async URL 转为 psycopg 格式的连接串"""
    url = settings.agent_database_url
    # postgresql+asyncpg://... → postgresql://...
    if "+asyncpg" in url:
        url = url.replace("+asyncpg", "")
    return url


_checkpointer: AsyncPostgresSaver | None = None
_pool: AsyncConnectionPool | None = None


async def get_checkpointer() -> AsyncPostgresSaver:
    """获取全局 checkpointer 单例（基于连接池，应用生命周期内复用）"""
    global _checkpointer, _pool
    if _checkpointer is None:
        conn_string = _get_postgres_conn_string()
        # autocommit=True 避免 CREATE INDEX CONCURRENTLY 报错
        _pool = AsyncConnectionPool(
            conninfo=conn_string,
            open=False,
            kwargs={"autocommit": True},
        )
        await _pool.open()
        _checkpointer = AsyncPostgresSaver(conn=_pool)
        await _checkpointer.setup()
    return _checkpointer


async def close_checkpointer() -> None:
    """关闭连接池，应用退出时调用"""
    global _checkpointer, _pool
    if _pool is not None:
        await _pool.close()
        _pool = None
        _checkpointer = None
