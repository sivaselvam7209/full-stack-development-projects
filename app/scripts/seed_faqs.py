# app/scripts/seed_faqs.py
"""
Seed the FAQ table with iCruise Egypt help content (110+ Q&As grounded in the
real product: Nile cruise booking, Stripe/Wallet payments, tiered refund policy,
e-tickets, OTP security, etc.).

Idempotent — skips any question already present, so it's safe to re-run.

Run:  ./icruise_env/Scripts/python -m app.scripts.seed_faqs
"""
from app.db.session import SessionLocal
from app.models.Faq import FAQ
from app.repositories import faq_repository as repo

# (category, question, answer)
FAQS = [
    # ---------------------------- BOOKING ----------------------------
    ("Booking", "How do I book a cruise on iCruise Egypt?",
     "Browse available cruises from your dashboard, open the one you like, choose a cabin, enter each traveler's details, and pay. Once payment succeeds your booking is confirmed and you get a booking reference."),
    ("Booking", "How do I know my booking is confirmed?",
     "A confirmed booking shows the status 'Confirmed' with a booking reference (like BK-2026-123456 or TRV-XXXXXXXX). You'll also receive a confirmation email, and it will appear under 'My Bookings' on your dashboard."),
    ("Booking", "What does a 'Pending' booking status mean?",
     "Pending means your payment or confirmation is still being processed. Once payment is completed and verified, the status changes to Confirmed. If it stays pending, check your payment method or contact support."),
    ("Booking", "What is a booking reference and where do I find it?",
     "It's the unique code for your booking (e.g. BK-2026-123456 for AI bookings or TRV-XXXXXXXX for direct bookings). You'll find it on the confirmation screen, your e-ticket, the confirmation email, and under 'My Bookings'."),
    ("Booking", "Can I book a cruise for someone else?",
     "Yes. During booking you enter the traveler's name, age, passport and contact details, so you can book on behalf of family or friends. Make sure their details match their travel documents."),
    ("Booking", "How many guests can I add to one booking?",
     "You can add multiple guests to a single booking. Enter the number of passengers and each traveler's details; the total price updates automatically based on the number of guests."),
    ("Booking", "What cabin types are available?",
     "We offer Standard, Deluxe and Suite cabins. Each has different pricing and amenities — you can see the price per person for each cabin type while booking."),
    ("Booking", "What is the difference between Standard, Deluxe and Suite cabins?",
     "Standard cabins are our most affordable comfortable option, Deluxe cabins offer more space and upgraded amenities, and Suites are the most premium with the best views and services. Prices increase from Standard to Suite."),
    ("Booking", "Can I choose my cabin number?",
     "Your cabin type is selected during booking, and a cabin number is assigned automatically and shown on your e-ticket. For a specific cabin request, raise a support ticket and our team will check availability."),
    ("Booking", "How do I add traveler details to my booking?",
     "In the booking flow you'll enter each guest's name, age, passport number and contact. These details appear on your e-ticket, so please enter them exactly as on the passenger's ID."),
    ("Booking", "Can I edit my booking after confirming it?",
     "Some details can't be changed once confirmed. For changes to guest details, dates or cabin, raise a support ticket from the Help & Support chat and our team will assist where possible."),
    ("Booking", "What information do I need to complete a booking?",
     "You'll need each traveler's full name, age, passport number and contact details, your preferred cabin type and travel dates, plus a payment method (card or iCruise Wallet)."),
    ("Booking", "Do I need a passport number to book?",
     "Yes, a passport number is part of the traveler details and appears on your e-ticket. Please make sure it matches the passenger's actual passport."),
    ("Booking", "What are 'My Dates are Flexible' bookings?",
     "If you don't have fixed travel dates, you can select 'My Dates are Flexible'. These bookings follow the standard cancellation policy for refunds rather than a fixed departure countdown."),
    ("Booking", "How far in advance can I book a cruise?",
     "You can book as soon as a cruise is listed. Booking earlier usually gives you better cabin availability and the most flexible refund terms if your plans change."),
    ("Booking", "Where can I see all my bookings?",
     "Open your dashboard and go to the 'My Bookings' tab. You can filter by All, Confirmed, Pending or Cancelled, and open any booking to view details, cancel, or download the e-ticket."),
    ("Booking", "Why is my booking still showing pending payment?",
     "This usually means the payment didn't complete. Try paying again from the booking, check your card or wallet balance, and if money was deducted but it's still pending, contact support with your booking reference."),
    ("Booking", "How do I use the Smart Trip Planner to book?",
     "The Smart Trip Planner (Seshat AI) guides you step by step — pick your cruise, cabin, guest details and dates, then review the price breakdown and continue to payment. It's our AI-powered booking flow."),
    ("Booking", "Can I book without using the AI planner?",
     "Yes. You can book directly from a cruise listing without the AI planner. Both flows apply the same pricing, 8% tax and refund policy."),
    ("Booking", "How do I select travel dates for my cruise?",
     "During booking you choose your departure (and return) dates, or select 'My Dates are Flexible' if you're not fixed yet. Your dates and ports appear on your e-ticket."),
    ("Booking", "What happens after I pay for my booking?",
     "Your booking is confirmed, you receive a confirmation email, an e-ticket with a QR code is generated, and the booking appears under 'My Bookings' with a Confirmed status."),
    ("Booking", "Do children need a separate booking?",
     "Children are added as guests on the same booking with their own details (name and age). You don't need a separate booking for each child in the same party."),
    ("Booking", "How do I view the itinerary and ports of my cruise?",
     "Open your booking or e-ticket to see the travel dates and the ports covered on your cruise. The e-ticket lists departure/return and all ports on the route."),
    ("Booking", "Can I request special assistance for my cruise?",
     "Yes — raise a support ticket from Help & Support describing your needs (mobility, dietary, medical) and our team will coordinate with the cruise partner."),
    ("Booking", "Why can't I find a specific cruise?",
     "The cruise may not be currently published or may be fully booked. Try browsing all available cruises from your dashboard, or contact support to check availability."),
    ("Booking", "How do I know which partner operates my cruise?",
     "Each cruise is operated by a verified iCruise partner. The ship/operator name is shown on the cruise details and your booking card."),
    ("Booking", "Can I change the number of passengers after booking?",
     "Changing passenger count after confirmation isn't guaranteed. Raise a support ticket with your booking reference and the desired change, and our team will advise on availability and any price difference."),
    ("Booking", "Do you offer group bookings?",
     "For larger groups, add all guests to one booking where possible, or raise a support ticket so our team can help coordinate cabins and pricing for your group."),
    ("Booking", "What does the price per person include?",
     "The per-person price reflects the cabin fare. Your total also adds the base cruise price and 8% tax, minus any active discount — you can see this in the price breakdown before paying."),
    ("Booking", "How do I download my booking confirmation?",
     "Your confirmation is emailed to you, and your e-ticket is available from the booking card ('Download E-Ticket'). You can download it as a PDF, print, or share it."),

    # ---------------------------- PAYMENT ----------------------------
    ("Payment", "What payment methods does iCruise Egypt accept?",
     "We accept credit/debit cards via Stripe and payments from your iCruise Wallet. You choose your method during checkout."),
    ("Payment", "How do I pay with my credit or debit card?",
     "Select the card/Stripe option at checkout and complete the secure Stripe payment. Once it succeeds, your booking is confirmed automatically."),
    ("Payment", "What is the iCruise Wallet?",
     "The iCruise Wallet is your in-app balance. You can top it up and use it to pay for bookings, and approved refunds can be credited straight back to it for faster reuse."),
    ("Payment", "How do I pay using my iCruise Wallet?",
     "Choose Wallet at checkout. If your balance covers the total, the payment completes instantly; if not, top up the shortfall and try again."),
    ("Payment", "How do I add money to my wallet?",
     "Use the 'Add Wallet amount' option and pay the top-up via card. Your wallet balance updates so you can use it for bookings."),
    ("Payment", "Is my card payment secure?",
     "Yes. Card payments are processed securely through Stripe, and we do not store your full card details on our servers."),
    ("Payment", "What is the 8% tax on my booking?",
     "An 8% tax is applied to every booking after any discount. It's shown clearly in the price breakdown before you pay, and it's included in the total charged."),
    ("Payment", "Why was I charged tax on my cruise?",
     "The 8% tax is a standard charge added to the fare (after discounts) on all bookings. You can see the exact tax amount in the price breakdown."),
    ("Payment", "What happens if my payment fails?",
     "Your booking stays pending and no confirmation is issued. You can retry payment; if money was deducted but the booking didn't confirm, contact support and it will be reconciled or refunded."),
    ("Payment", "Money was deducted but my booking didn't confirm — what do I do?",
     "Don't pay again immediately. Open Help & Support, share your booking reference or transaction ID, and our team will trace the payment and confirm or refund it."),
    ("Payment", "Do you store my card details?",
     "No. Card payments are handled by Stripe and your full card number is not stored on iCruise servers."),
    ("Payment", "What currency are prices shown in?",
     "Prices are displayed in US dollars (USD) across the booking and payment screens."),
    ("Payment", "Why do I need an OTP for wallet payments?",
     "For your security, wallet payments are verified with a one-time password (OTP) sent to your email, so only you can authorize spending from your balance."),
    ("Payment", "How long is the payment OTP valid?",
     "The wallet payment OTP is valid for a short window (a few minutes). If it expires, request a new one and complete the payment promptly."),
    ("Payment", "Can I get a receipt for my payment?",
     "Yes — you receive a booking confirmation email, and card payments have a Stripe receipt. For anything else, raise a support ticket and we'll help."),
    ("Payment", "What is included in the total price?",
     "The total = base cruise price + cabin price − any discount + 8% tax. The breakdown is shown before you confirm payment."),
    ("Payment", "What is the difference between base price and cabin price?",
     "The base price is the cruise's standard fare component, and the cabin price depends on the cabin type you choose (Standard, Deluxe or Suite). Both are combined, then tax is applied."),
    ("Payment", "Are there any hidden charges?",
     "No hidden charges — the price breakdown shows the base price, cabin price, any discount and the 8% tax before you pay. What you see is what you're charged."),
    ("Payment", "My wallet balance isn't enough — what can I do?",
     "Add the shortfall using 'Add Wallet amount' (paid by card), or switch to paying the full amount by card at checkout."),
    ("Payment", "Can I change my payment method before paying?",
     "Yes — at checkout you can switch between card (Stripe) and iCruise Wallet before completing the payment."),

    # -------------------------- REFUND QUERY --------------------------
    ("Refund Query", "What is your refund policy?",
     "Refunds depend on how far before departure you cancel: 90+ days = 100%, 60-89 days = 75%, 30-59 days = 50%, 15-29 days = 25%, and less than 15 days = no refund. Approved refunds are processed within 4 business days."),
    ("Refund Query", "How long does a refund take?",
     "Once approved, refunds are processed within 4 business days and go back to your original payment method or iCruise Wallet. Your bank or card provider may add a little extra time."),
    ("Refund Query", "How do I request a refund?",
     "Cancel your booking from 'My Bookings' — if it was paid, a refund request is opened automatically for admin review based on the cancellation policy."),
    ("Refund Query", "How do I cancel my booking?",
     "Open the booking from your dashboard and click 'Cancel Booking'. Review the refund policy, pick a reason, choose where the refund should go, and confirm."),
    ("Refund Query", "Will I get a full refund if I cancel?",
     "You get 100% only if you cancel 90 or more days before departure. Closer to departure the refundable percentage decreases per the cancellation policy."),
    ("Refund Query", "How much refund will I get based on when I cancel?",
     "90+ days before departure = 100%, 60-89 days = 75%, 30-59 days = 50%, 15-29 days = 25%, and under 15 days = 0%. The cancellation preview shows your estimated refund."),
    ("Refund Query", "Is there a cancellation fee?",
     "A cancellation fee may apply depending on how close to departure you cancel — it's the portion of the fare not refunded under the tiered policy."),
    ("Refund Query", "Where does my refund go?",
     "When cancelling you choose the destination: back to your original payment method (card/bank via Stripe) or to your iCruise Wallet. Wallet-paid bookings are refunded to the wallet."),
    ("Refund Query", "Can I get my refund to my wallet instead of my card?",
     "Yes. When you cancel, select 'Wallet' as the refund destination to have the amount credited to your iCruise Wallet for faster reuse."),
    ("Refund Query", "How do I check my refund status?",
     "After cancelling, use 'View Refund Status' / 'Track Refund' on the booking, or ask the support chatbot with your booking reference. Statuses are Pending/Processing, Completed or Rejected."),
    ("Refund Query", "What does a 'Processing' refund status mean?",
     "Processing means your refund has been approved/initiated and will reflect in your account within 4 business days — no action is needed from you."),
    ("Refund Query", "What does a 'Completed' refund status mean?",
     "Completed means the refund has been processed to your chosen destination (card or wallet). If it's a card refund, allow a little time for your bank to post it."),
    ("Refund Query", "Why was my refund request rejected?",
     "A refund can be declined if it falls outside the cancellation policy (for example cancelling too close to or after departure). The rejection reason is shown; you can reply in support if you believe there's an exception."),
    ("Refund Query", "Can I cancel a booking after departure?",
     "Once the departure date has passed, a refund is generally not available under the cancellation policy. Contact support if you believe there are exceptional circumstances."),
    ("Refund Query", "What if I cancel less than 15 days before departure?",
     "Cancellations made under 15 days before departure are not eligible for a refund per the policy (0%). You can still cancel the booking itself."),
    ("Refund Query", "How is the refund amount calculated?",
     "It's the amount you paid multiplied by the refund percentage for your cancellation window, minus any cancellation fee. The exact figure is shown before you confirm."),
    ("Refund Query", "Do flexible-date bookings get refunds?",
     "Yes. 'My Dates are Flexible' bookings follow the standard cancellation policy — they're not treated as already departed, so you can still request a refund."),
    ("Refund Query", "My refund is taking longer than expected — what should I do?",
     "If it's past the 4 business-day window, ask the support chatbot with your booking reference. If it's overdue, a ticket is raised automatically so our team can prioritize it."),
    ("Refund Query", "Will I be notified when my refund is processed?",
     "Yes — you can track the status live from your booking, and the status updates to Completed once the refund is processed."),
    ("Refund Query", "Can the admin refund a custom amount?",
     "In special cases an admin can process a manual (custom) amount, but it's still refunded to the destination you chose (card or wallet). The amount entered is exactly what you receive."),

    # -------------------------- ACCOUNT ISSUE --------------------------
    ("Account Issue", "How do I create an account on iCruise Egypt?",
     "Sign up with your name, email and phone number, set a password, and verify your email with the OTP we send. Once verified, your account is active."),
    ("Account Issue", "How do I log in to my account?",
     "Use your registered email and password on the login page. If you've forgotten your password, use 'Forgot Password' to reset it."),
    ("Account Issue", "I forgot my password — how do I reset it?",
     "Click 'Forgot Password', enter your email, verify the OTP we send, and set a new password. Your new password can't match your recent passwords."),
    ("Account Issue", "How do I change my email address?",
     "Go to Profile, edit your email, and verify the new address with the OTP we send before saving. This keeps your account secure."),
    ("Account Issue", "Why do I need an OTP to change my email?",
     "Changing your email is a sensitive change, so we require a one-time password (OTP) to confirm it's really you. This is mandatory and can't be skipped."),
    ("Account Issue", "How do I update my profile information?",
     "Open the Profile tab on your dashboard, click 'Edit Profile', update your name, email or phone, and save. Email changes require OTP verification."),
    ("Account Issue", "How do I change my phone number?",
     "In Profile → Edit Profile, update your phone number (include the country code, e.g. +20) and save. We check that the number isn't already registered to another account."),
    ("Account Issue", "Why is my session logging out?",
     "For security, sessions expire after a period of inactivity (about 15 minutes). Just log back in to continue where you left off."),
    ("Account Issue", "My password expired — what do I do?",
     "If your password expires from long inactivity, use 'Forgot Password' to set a new one, then log in normally. You'll get reminder emails before it expires."),
    ("Account Issue", "How do I verify my email during signup?",
     "After signing up, we email you a 6-digit OTP. Enter it on the verification screen to activate your account. The OTP expires in 10 minutes."),
    ("Account Issue", "What email domains are allowed for signup?",
     "We accept common providers like gmail.com, outlook.com, yahoo.com, icloud.com and similar. If your domain isn't accepted, try a supported email address."),
    ("Account Issue", "Can I use the same email for multiple accounts?",
     "No. Each email can be linked to only one account. If your email is already registered, use login or password reset instead of creating a new account."),
    ("Account Issue", "How do I keep my account secure?",
     "Use a strong, unique password, never share your OTPs, and complete OTP verification for sensitive changes. Log out on shared devices."),
    ("Account Issue", "I didn't receive my OTP email — what should I do?",
     "Check your spam/junk folder, make sure the email is correct, wait a moment, then request a new OTP. If it still doesn't arrive, contact support."),
    ("Account Issue", "How do I edit my traveler information?",
     "Traveler details on a booking are entered at booking time. To update saved profile details, use Profile → Edit Profile; for changes to an existing booking, raise a support ticket."),

    # ---------------------------- E-TICKET -----------------------------
    ("E-ticket", "What is an e-ticket and how do I get it?",
     "An e-ticket is your digital cruise ticket with your booking details and a scannable QR code. It's generated once your booking is confirmed and available from the booking card."),
    ("E-ticket", "How do I download my e-ticket?",
     "Open your confirmed booking and click 'Download E-Ticket' — you can save it as a PDF, print it, or share it. It includes your cruise, cabin, dates, ports and QR code."),
    ("E-ticket", "How do I share my e-ticket?",
     "From the e-ticket view, use the Share option to send it (for example via WhatsApp). You can also download the PDF and share that file."),
    ("E-ticket", "I didn't receive my e-ticket — what should I do?",
     "Open the support chatbot, choose 'E-ticket', pick your issue and enter your Booking ID. We'll resend the e-ticket to your registered email and raise a ticket if needed."),
    ("E-ticket", "What is the QR code on my e-ticket for?",
     "The QR code uniquely identifies your booking and is scanned at boarding to verify your ticket. Keep your e-ticket handy on your phone or printed."),
    ("E-ticket", "Do I need to print my e-ticket?",
     "No — you can show it on your phone at boarding. Printing is optional if you prefer a paper copy."),
    ("E-ticket", "What should I carry when boarding the cruise?",
     "Bring your e-ticket (printed or on your phone) with its QR code, plus a valid passport/ID matching the traveler details on your booking."),

    # ------------------------------ OTHER ------------------------------
    ("Other", "What destinations does iCruise Egypt offer?",
     "iCruise Egypt focuses on Nile and Egypt cruise experiences across various routes and ports. Browse the Destinations menu on your dashboard for current options."),
    ("Other", "What ports will my cruise visit?",
     "The ports on your route are listed on your e-ticket under 'Travel Dates & Ports' and on the cruise details page."),
    ("Other", "How long are the cruises?",
     "Cruise durations vary by itinerary and are shown as nights/days on the booking and e-ticket (for example '5 Nights / 6 Days')."),
    ("Other", "Can I save cruises to view later?",
     "Yes — tap the heart icon on any cruise to save it. Saved cruises appear under the 'Saved' tab on your dashboard for quick access."),
    ("Other", "How do I use the Saved Cruises feature?",
     "Tap the heart on a cruise to save it, then open the 'Saved' tab to view or book it later. Tap the heart again to remove it from saved."),
    ("Other", "How do I contact customer support?",
     "Use the Help & Support chatbot on your dashboard (bottom-right icon). It can answer FAQs, check your bookings/refunds, resend e-tickets, and raise a support ticket."),
    ("Other", "How do I raise a support ticket?",
     "In the support chatbot, describe your issue with your booking reference, or use 'Create a ticket manually'. The AI assistant raises a ticket when a human agent is needed."),
    ("Other", "Can I track my support ticket status?",
     "Yes — open 'My Tickets' in the support chatbot to see your tickets and their status, and continue the conversation on any open ticket."),
    ("Other", "What languages does iCruise Egypt support?",
     "The platform supports English and Arabic. You can switch languages using the EN | AR toggle in the header."),
    ("Other", "Is iCruise Egypt available in Arabic?",
     "Yes. Select 'AR' from the language toggle to use the app in Arabic; choose 'EN' to switch back to English."),
    ("Other", "How does the AI travel assistant work?",
     "Seshat AI (Smart Trip Planner) helps you plan and book step by step and generate itineraries, while the support assistant answers questions using your real booking, refund and payment data."),
    ("Other", "What is the Seriousness Index on my dashboard?",
     "It's a simple indicator of your booking commitment — the share of your bookings you kept versus cancelled. Higher means fewer cancellations."),
    ("Other", "How do I see my upcoming and completed trips?",
     "Your dashboard shows quick stats for Upcoming Trips and Completed trips, and the 'My Bookings' tab lists every booking with its status."),
    ("Other", "Is food included in my cruise?",
     "Inclusions vary by cruise and cabin. Check the cruise details for what's included; for specific dietary needs, raise a support ticket and we'll coordinate with the operator."),
    ("Other", "What should I pack for a Nile cruise?",
     "Pack light comfortable clothing, sun protection, a hat, comfortable shoes for shore excursions, and your travel documents. Always carry your e-ticket and passport."),
    ("Other", "Can I get help while onboard the cruise?",
     "Onboard services are handled by the cruise operator. For booking, payment or refund questions, use the iCruise Help & Support chatbot anytime."),
    ("Other", "How do I know my data is safe with iCruise?",
     "We use secure authentication, OTP verification for sensitive changes, and process card payments through Stripe without storing full card numbers."),
]


def main():
    db = SessionLocal()
    added = skipped = 0
    try:
        existing = {(f.question or "").strip().lower() for f in repo.get_all_faqs(db)}
        for category, question, answer in FAQS:
            if question.strip().lower() in existing:
                skipped += 1
                continue
            repo.create_faq(
                db=db,
                category=category,
                question=question,
                answer=answer,
                status="Active",
                created_by=None,
            )
            existing.add(question.strip().lower())
            added += 1

        # Keep categories in sync on re-run (e.g. move e-ticket FAQs that were
        # previously seeded under "Other" into the "E-ticket" topic).
        recategorized = 0
        by_question = {(q or "").strip().lower(): cat for cat, q, _ in FAQS}
        for f in repo.get_all_faqs(db):
            want = by_question.get((f.question or "").strip().lower())
            if want and f.category != want:
                f.category = want
                recategorized += 1
        if recategorized:
            db.commit()

        print(f"FAQ seed complete: {added} added, {skipped} skipped, {recategorized} recategorized. Total defined: {len(FAQS)}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
