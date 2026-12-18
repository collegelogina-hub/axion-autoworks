from django.contrib import admin
from apps.loyalty.models import (
    CreditReservation,
    CreditTransaction,
    CustomerCreditAccount,
    CustomerOffer,
    LoyaltyConfiguration,
    Offer,
)

admin.site.register(Offer)
admin.site.register(CustomerOffer)
admin.site.register(LoyaltyConfiguration)
admin.site.register(CustomerCreditAccount)
admin.site.register(CreditTransaction)
admin.site.register(CreditReservation)
