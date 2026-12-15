"""Add year-scoped community profiles, social links and relationship controls."""
from alembic import op
import sqlalchemy as sa

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "community_profiles",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("owner", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
        sa.Column("diagnosis", sa.JSON(), nullable=True),
        sa.Column("visible", sa.Boolean(), nullable=False),
        sa.Column("recommend", sa.Boolean(), nullable=False),
        sa.UniqueConstraint("owner", "year"),
    )
    op.create_index("ix_community_profiles_owner", "community_profiles", ["owner"])
    op.create_index("ix_community_profiles_eligibility", "community_profiles", ["year", "visible", "recommend"])
    op.create_table(
        "social_links",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("owner", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("site", sa.String(20), nullable=False),
        sa.Column("url", sa.String(500), nullable=False),
        sa.Column("public", sa.Boolean(), nullable=False),
        sa.Column("updated_at", sa.String(40), nullable=False),
    )
    op.create_index("ix_social_links_owner", "social_links", ["owner"])
    op.create_table(
        "relationships",
        sa.Column("owner", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("target", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("action", sa.String(12), nullable=False),
    )
    op.create_index("ix_relationships_target", "relationships", ["target"])


def downgrade():
    op.drop_index("ix_relationships_target", table_name="relationships")
    op.drop_table("relationships")
    op.drop_index("ix_social_links_owner", table_name="social_links")
    op.drop_table("social_links")
    op.drop_index("ix_community_profiles_eligibility", table_name="community_profiles")
    op.drop_index("ix_community_profiles_owner", table_name="community_profiles")
    op.drop_table("community_profiles")
