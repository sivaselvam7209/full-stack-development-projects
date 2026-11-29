from sqlalchemy.orm import Session

from app.models.deck import Deck
from app.schemas.deck import deck_create


def create_deck(db: Session, deck_data: deck_create):
    deck = Deck(
        name=deck_data.name,
        status=deck_data.status
    )

    db.add(deck)
    db.commit()
    db.refresh(deck)

    return deck


def get_all_decks(db: Session):
    decks = (
        db.query(Deck)
        .order_by(Deck.id.asc())
        .all()
    )

    return decks


def get_deck_by_id(db: Session, deck_id: int):
    deck = (
        db.query(Deck)
        .filter(Deck.id == deck_id)
        .first()
    )

    return deck


def update_deck(
    db: Session,
    deck_id: int,
    deck_data: deck_create
):
    deck = (
        db.query(Deck)
        .filter(Deck.id == deck_id)
        .first()
    )

    if not deck:
        return None

    deck.name = deck_data.name
    deck.status = deck_data.status

    db.commit()
    db.refresh(deck)

    return deck


def delete_deck(db: Session, deck_id: int):
    deck = (
        db.query(Deck)
        .filter(Deck.id == deck_id)
        .first()
    )

    if not deck:
        return None

    db.delete(deck)
    db.commit()

    return True
