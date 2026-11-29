"""add chat tables with priority and escalation support

Revision ID: a1b2c3d4e5f6
Revises: 5e417fccccf3
Create Date: 2026-09-22 18:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, Sequence[str]] = '5e417fccccf3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create missing chat objects and record exactly what this revision owns."""
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    created_conversations = not inspector.has_table('chat_conversations')
    created_messages = not inspector.has_table('chat_messages')
    added_priority = False
    added_source = False
    added_source_fk = False
    created_indexes = []

    if created_conversations:
        op.create_table(
            'chat_conversations',
            sa.Column('id', sa.Integer(), nullable=False),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
            sa.Column('conversation_type', sa.String(length=32), nullable=False),
            sa.Column('conversation_key', sa.String(length=160), nullable=False),
            sa.Column('traveler_id', sa.Integer(), nullable=True),
            sa.Column('partner_id', sa.Integer(), nullable=True),
            sa.Column('admin_id', sa.Integer(), nullable=True),
            sa.Column('booking_id', sa.Integer(), nullable=True),
            sa.Column('cruise_id', sa.Integer(), nullable=True),
            sa.Column('subject', sa.String(length=255), nullable=True),
            sa.Column('priority', sa.String(length=10), nullable=False, server_default='normal'),
            sa.Column('source_conversation_id', sa.Integer(), nullable=True),
            sa.PrimaryKeyConstraint('id'),
            sa.ForeignKeyConstraint(['traveler_id'], ['users.id']),
            sa.ForeignKeyConstraint(['partner_id'], ['users.id']),
            sa.ForeignKeyConstraint(['admin_id'], ['admins.id']),
            sa.ForeignKeyConstraint(['booking_id'], ['bookings.id']),
            sa.ForeignKeyConstraint(['cruise_id'], ['cruises.id']),
            sa.ForeignKeyConstraint(['source_conversation_id'], ['chat_conversations.id'], name='fk_chat_conversations_source'),
            sa.UniqueConstraint('conversation_key', name='uq_chat_conversations_key'),
        )
    else:
        existing_cols = {c['name'] for c in inspector.get_columns('chat_conversations')}
        if 'priority' not in existing_cols:
            op.add_column('chat_conversations',
                sa.Column('priority', sa.String(length=10), nullable=False, server_default='normal'))
            added_priority = True
        if 'source_conversation_id' not in existing_cols:
            op.add_column('chat_conversations',
                sa.Column('source_conversation_id', sa.Integer(), nullable=True))
            added_source = True
        foreign_keys = sa.inspect(conn).get_foreign_keys('chat_conversations')
        if not any(fk['constrained_columns'] == ['source_conversation_id']
                   and fk['referred_table'] == 'chat_conversations' for fk in foreign_keys):
            op.create_foreign_key('fk_chat_conversations_source',
                'chat_conversations', 'chat_conversations',
                ['source_conversation_id'], ['id'])
            added_source_fk = True

    for name, columns in (
        ('ix_chat_conversations_id', ['id']),
        ('ix_chat_conversations_conversation_type', ['conversation_type']),
        ('ix_chat_conversations_traveler', ['traveler_id', 'updated_at']),
        ('ix_chat_conversations_partner', ['partner_id', 'updated_at']),
        ('ix_chat_conversations_admin', ['admin_id', 'updated_at']),
        ('ix_chat_conversations_source', ['source_conversation_id']),
    ):
        if _create_index_safe(name, 'chat_conversations', columns):
            created_indexes.append(name)

    if created_messages:
        op.create_table(
            'chat_messages',
            sa.Column('id', sa.Integer(), nullable=False),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
            sa.Column('conversation_id', sa.Integer(), nullable=False),
            sa.Column('sender_user_id', sa.Integer(), nullable=True),
            sa.Column('sender_admin_id', sa.Integer(), nullable=True),
            sa.Column('sender_role', sa.String(length=20), nullable=False),
            sa.Column('content', sa.Text(), nullable=False),
            sa.Column('is_read', sa.Boolean(), nullable=False, server_default='false'),
            sa.Column('read_at', sa.DateTime(timezone=True), nullable=True),
            sa.PrimaryKeyConstraint('id'),
            sa.ForeignKeyConstraint(['conversation_id'], ['chat_conversations.id'], ondelete='CASCADE'),
            sa.ForeignKeyConstraint(['sender_user_id'], ['users.id']),
            sa.ForeignKeyConstraint(['sender_admin_id'], ['admins.id']),
        )
    for name, columns in (
        ('ix_chat_messages_id', ['id']),
        ('ix_chat_messages_conversation_id', ['conversation_id']),
        ('ix_chat_messages_history', ['conversation_id', 'created_at', 'id']),
        ('ix_chat_messages_unread', ['conversation_id', 'is_read']),
    ):
        if _create_index_safe(name, 'chat_messages', columns):
            created_indexes.append(name)

    # Downgrade cannot infer whether a table or index predated this revision.
    op.create_table('chat_migration_ownership',
        sa.Column('revision', sa.String(12), primary_key=True),
        sa.Column('created_conversations', sa.Boolean(), nullable=False),
        sa.Column('created_messages', sa.Boolean(), nullable=False),
        sa.Column('added_priority', sa.Boolean(), nullable=False),
        sa.Column('added_source', sa.Boolean(), nullable=False),
        sa.Column('added_source_fk', sa.Boolean(), nullable=False),
        sa.Column('created_indexes', sa.Text(), nullable=False),
    )
    conn.execute(sa.text(
        'INSERT INTO chat_migration_ownership '
        '(revision, created_conversations, created_messages, added_priority, added_source, added_source_fk, created_indexes) '
        'VALUES (:revision, :created_conversations, :created_messages, :added_priority, :added_source, :added_source_fk, :created_indexes)'
    ), {
        'revision': revision,
        'created_conversations': created_conversations,
        'created_messages': created_messages,
        'added_priority': added_priority,
        'added_source': added_source,
        'added_source_fk': added_source_fk,
        'created_indexes': ','.join(created_indexes),
    })


def downgrade() -> None:
    """Remove only chat objects recorded as created by this revision."""
    conn = op.get_bind()
    state = conn.execute(sa.text(
        'SELECT created_conversations, created_messages, added_priority, added_source, '
        'added_source_fk, created_indexes FROM chat_migration_ownership WHERE revision = :revision'
    ), {'revision': revision}).mappings().one()
    indexes = set(filter(None, state['created_indexes'].split(',')))
    if state['created_messages']:
        op.drop_table('chat_messages')
    else:
        for name in ('ix_chat_messages_unread', 'ix_chat_messages_history',
                     'ix_chat_messages_conversation_id', 'ix_chat_messages_id'):
            if name in indexes:
                op.drop_index(name, table_name='chat_messages')

    if state['created_conversations']:
        op.drop_table('chat_conversations')
    else:
        for name in ('ix_chat_conversations_source', 'ix_chat_conversations_admin',
                     'ix_chat_conversations_partner', 'ix_chat_conversations_traveler',
                     'ix_chat_conversations_conversation_type', 'ix_chat_conversations_id'):
            if name in indexes:
                op.drop_index(name, table_name='chat_conversations')
        if state['added_source_fk']:
            op.drop_constraint('fk_chat_conversations_source', 'chat_conversations', type_='foreignkey')
        if state['added_source']:
            op.drop_column('chat_conversations', 'source_conversation_id')
        if state['added_priority']:
            op.drop_column('chat_conversations', 'priority')
    op.drop_table('chat_migration_ownership')


# ── helpers ────────────────────────────────────────────────────────────────
def _create_index_safe(name: str, table: str, columns: list[str]) -> bool:
    """Create an index only if it does not already exist."""
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing = {idx['name'] for idx in inspector.get_indexes(table)}
    if name not in existing:
        op.create_index(name, table, columns)
        return True
    return False
