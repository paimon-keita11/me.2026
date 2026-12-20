"""Share inference rate limits and upstream backoff across API workers."""
from alembic import op
import sqlalchemy as sa

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "adaption_inference_window",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("reservations", sa.JSON(), nullable=False),
        sa.Column("blocked_until", sa.Float(), nullable=False),
    )


def downgrade():
    op.drop_table("adaption_inference_window")
