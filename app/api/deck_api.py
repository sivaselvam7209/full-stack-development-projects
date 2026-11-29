from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.dependencies import get_current_user

from app.schemas.deck import (
    deck_create,
    deck_response,
    deck_list_response
)

from app.services.deck_service import (
    create_deck,
    get_all_decks,
    get_deck_by_id,
    update_deck,
    delete_deck
)


router = APIRouter(
    prefix="/decks",
    tags=["Decks"]
)


def _require_admin(check_user):
    role = getattr(check_user.role, "value", check_user.role)
    if str(role).lower() != "admin":
        raise HTTPException(status_code=403, detail="Only admin can manage decks")


@router.post("", response_model=deck_response)
def create_deck_api(
    deck_data: deck_create,
    db: Session = Depends(get_db),
    check_user=Depends(get_current_user)
):
    _require_admin(check_user)
    return create_deck(db, deck_data)


@router.get("", response_model=deck_list_response)
def get_all_decks_api(
    db: Session = Depends(get_db)
):
    decks = get_all_decks(db)

    return {
        "decks": decks
    }


@router.get("/{deck_id}", response_model=deck_response)
def get_deck_api(
    deck_id: int,
    db: Session = Depends(get_db)
):
    deck = get_deck_by_id(db, deck_id)

    if not deck:
        raise HTTPException(
            status_code=404,
            detail="Deck not found"
        )

    return deck


@router.put("/{deck_id}", response_model=deck_response)
def update_deck_api(
    deck_id: int,
    deck_data: deck_create,
    db: Session = Depends(get_db),
    check_user=Depends(get_current_user)
):
    _require_admin(check_user)

    deck = update_deck(db, deck_id, deck_data)

    if not deck:
        raise HTTPException(
            status_code=404,
            detail="Deck not found"
        )

    return deck


@router.delete("/{deck_id}")
def delete_deck_api(
    deck_id: int,
    db: Session = Depends(get_db),
    check_user=Depends(get_current_user)
):
    _require_admin(check_user)

    result = delete_deck(db, deck_id)

    if not result:
        raise HTTPException(
            status_code=404,
            detail="Deck not found"
        )

    return {
        "message": "Deck deleted successfully"
    }
