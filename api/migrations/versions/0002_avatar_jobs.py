"""Store year-scoped avatar jobs and an installation-wide generation counter."""
from alembic import op
import sqlalchemy as sa

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "avatar_jobs",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("owner", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("provider", sa.String(20), nullable=False),
        sa.Column("fingerprint", sa.String(64), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("external_id", sa.String(512), nullable=True),
        sa.Column("image", sa.LargeBinary(), nullable=True),
        sa.UniqueConstraint("owner", "year", "provider", "fingerprint"),
    )
    op.create_index("ix_avatar_jobs_owner", "avatar_jobs", ["owner"])
    op.create_table(
        "avatar_budget",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("used", sa.Integer(), nullable=False),
    )


def downgrade():
    op.drop_table("avatar_budget")
    op.drop_index("ix_avatar_jobs_owner", table_name="avatar_jobs")
    op.drop_table("avatar_jobs")
