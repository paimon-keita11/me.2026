"""Keep conversations for each saved year separate."""
from alembic import op
import sqlalchemy as sa

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("chat_rooms", sa.Column("year", sa.Integer(), nullable=False, server_default="2026"))
    op.create_index("ix_chat_rooms_owner_target_year", "chat_rooms", ["owner", "target", "year"])


def downgrade():
    op.drop_index("ix_chat_rooms_owner_target_year", table_name="chat_rooms")
    op.drop_column("chat_rooms", "year")
