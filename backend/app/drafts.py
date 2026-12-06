from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class DraftRequest(BaseModel):
    product_id: UUID
    enquiry_id: UUID
    language: Literal["English", "Roman Urdu"]


def catalogue_reply(intent, language, product):
    """Keep every factual claim grounded in the selected catalogue entry."""
    roman = language == "Roman Urdu"
    subject = product["name"]
    price = format(float(product["price"]), ",.2f")
    if intent == "price":
        return f"{subject} ki qeemat PKR {price} hai." if roman else f"{subject} is priced at PKR {price}."
    if intent == "availability":
        return (f"{subject} ka size, rang aur stock confirm karna hoga." if roman
                else f"I’ll need to confirm the size, colour and stock for {subject}.")
    if intent == "delivery":
        return ("Delivery ka kharcha aur waqt confirm karna hoga." if roman
                else "I’ll need to confirm the delivery fee and timing for you.")
    return ("Main aap ki enquiry ki tafseel confirm karoon ga." if roman
            else "I’ll check the details of your enquiry and get back to you.")
