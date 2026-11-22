"""Workspace settings (cell colours, leave words, sheet defaults) as key -> JSON."""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.execute(
        "CREATE TABLE IF NOT EXISTS workspace_settings(key TEXT PRIMARY KEY, value JSONB NOT NULL)"
    )


def downgrade():
    op.execute("DROP TABLE IF EXISTS workspace_settings")
