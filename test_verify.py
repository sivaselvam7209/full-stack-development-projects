import asyncio
import stripe
from app.core.config import settings
from app.db.session import SessionLocal
from app.models.wallet import WalletTopup, WalletTopupStatus
from app.models.user import User
import os
from dotenv import load_dotenv
load_dotenv()
stripe.api_key = os.getenv("STRIPE_SECRET_KEY")

from decimal import Decimal

def test_verify():
    db = SessionLocal()
    try:
        # Get the specific topup
        topup = db.query(WalletTopup).filter(WalletTopup.topup_reference == "TOPUP-8DCDB7F4").first()
        if not topup:
            print("No pending topup found")
            return
            
        print(f"Testing topup {topup.topup_reference} for user {topup.wallet_id}")
        
        # We need the stripe session. We have topup.payment_reference which is the session ID.
        session_id = topup.payment_reference
        if not session_id:
            print("No payment_reference on topup")
            return
            
        print(f"Retrieving Stripe session: {session_id}")
        session = stripe.checkout.Session.retrieve(session_id)
        print("Payment status:", session.payment_status)
        
        topup_ref = session.metadata.get("topup_reference")
        amount = Decimal(str(session.metadata.get("amount", "0")))
        print(f"Metadata topup_ref={topup_ref}, amount={amount}")
        
        from app.repositories.wallet_repository import WalletRepository
        repo = WalletRepository(db)
        # Assuming wallet_id is user_id for now because they are 1-1, wait let's get the wallet
        from app.models.wallet import Wallet
        wallet = db.query(Wallet).filter(Wallet.id == topup.wallet_id).first()
        print(f"User ID: {wallet.user_id}")
        
        topup.status = WalletTopupStatus.SUCCESS
        repo.credit(
            wallet=wallet,
            amount=amount,
            description=f"Stripe Topup {topup_ref}",
            payment_reference=session.id
        )
        print("Credit successful")
        db.commit()
        print("Commit successful")
    except Exception as e:
        import traceback
        traceback.print_exc()
    finally:
        db.close()

if __name__ == "__main__":
    test_verify()
