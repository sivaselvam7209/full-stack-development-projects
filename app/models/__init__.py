from app.models.base import BaseModel
from app.models.user import User
from app.models.admin import Admin
from app.models.destination import Destination
from app.models.duration import Duration
from app.models.budget_category import BudgetCategory
from app.models.travel_style import TravelStyle, cruise_travel_styles
from app.models.cruise_master import CruiseMaster
from app.models.cruise import Cruise
from app.models.cruise_image import CruiseImage
from app.models.cabin import Cabin
from app.models.booking import Booking
from app.models.traveler_details import TravelerDetails
from app.models.discount import Discount
from app.models.request import CruiseRequest
from app.models.partner_request import PartnerRequest
from app.models.trip_planner_session import TripPlannerSession
from app.models.password_history import UserPasswordHistory
from app.models.price_override import PriceOverride
from app.models.temp_otp import TempOtp
from app.models.admin_password_history import AdminPasswordHistory
from app.models.cruise_mapping import CruiseMapping
from app.models.eticket import ETicket
from app.models.wallet import (
    Wallet, WalletTopup, WalletTopupStatus,
    WalletTransaction, WalletTransactionStatus, WalletTransactionType
)
# Help & Support (traveler + partner) — registered so their tables are created
from app.models.support_ticket import SupportTicket
from app.models.support_ticket_message import SupportTicketMessage
from app.models.Faq import FAQ
from app.models.announcement import Announcement
from app.models.commission_rate_history import CommissionRateHistory
from app.models.commission_rule import CommissionRule
from app.models.country_list import CountryList
from app.models.cruise_change_request import CruiseChangeRequest
from app.models.notification import Notification
from app.models.partner import Partner
from app.models.partner_account import PartnerAccount
from app.models.refund import Refund
from app.models.saved_cruise import SavedCruise
from app.models.user_preference import UserPreference
from app.models.push_subscription import PushSubscription
from app.models.push_notification import PushNotification
from app.models.cruise_search_event import CruiseSearchEvent
from app.models.rating import Rating, RatingStatusEnum
from app.models.chat import ChatConversation, ChatMessage
from app.models.deck import Deck
from app.models.amenity import Amenity
from app.models.cabin_amenities import CabinAmenity
from app.models.partner_payout import PartnerPayout
from app.models.partner_payout_run import PartnerPayoutRun
from app.models.port_location import PortLocation
from app.models.agency import DistributionAgency, AgencyStatus
from app.models.cabin_inventory import CabinUnit, CabinUnitReservation
from app.models.cruise_distribution import CruiseDistribution
from app.models.traveler_login_event import TravelerLoginEvent

__all__ = [
    "BaseModel", "User", "Admin",
    "Destination", "Duration", "BudgetCategory",
    "TravelStyle", "cruise_travel_styles",
    "CruiseMaster", "Cruise", "CruiseImage",
    "Cabin", "Booking", "TravelerDetails", "Discount",
    "CruiseRequest", "PartnerRequest",
    "TripPlannerSession", "UserPasswordHistory",
    "PriceOverride", "TempOtp", "AdminPasswordHistory",
    "CruiseMapping",
    "ETicket",
    "Wallet", "WalletTopup", "WalletTopupStatus",
    "WalletTransaction", "WalletTransactionStatus", "WalletTransactionType",
    "SupportTicket", "SupportTicketMessage",
    "FAQ", "Announcement", "CommissionRateHistory", "CommissionRule",
    "CountryList", "CruiseChangeRequest", "Notification", "Partner", "PartnerAccount",
    "Refund", "SavedCruise", "UserPreference",
    "PushSubscription", "PushNotification", "CruiseSearchEvent",
    "Rating", "RatingStatusEnum",
    "ChatConversation", "ChatMessage",
    "Deck", "Amenity", "CabinAmenity",
    "PartnerPayout", "PartnerPayoutRun", "PortLocation",
    "DistributionAgency", "AgencyStatus",
    "CabinUnit", "CabinUnitReservation",
    "CruiseDistribution",
    "TravelerLoginEvent",
]
