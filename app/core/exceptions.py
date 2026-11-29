"""
Custom exceptions for the application.
"""

class WalletNotFoundError(Exception):
    """Raised when a user's wallet cannot be found."""
    def __init__(self, user_id: int):
        self.user_id = user_id
        self.message = f"Wallet not found for user ID: {user_id}"
        super().__init__(self.message)

class WalletInactiveError(Exception):
    """Raised when a user's wallet is marked as inactive."""
    def __init__(self, user_id: int):
        self.user_id = user_id
        self.message = f"Wallet is inactive for user ID: {user_id}"
        super().__init__(self.message)

class InsufficientWalletBalanceError(Exception):
    """Raised when a wallet does not have enough balance for a transaction."""
    def __init__(self, available: float, required: float):
        self.available = available
        self.required = required
        self.message = f"Insufficient wallet balance. Available: {available}, Required: {required}"
        super().__init__(self.message)
