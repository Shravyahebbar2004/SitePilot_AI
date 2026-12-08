from __future__ import annotations

import re
from dataclasses import dataclass

from app.schemas.analysis import (
    ExtractedRequirementCandidate,
    PriorityLevel,
    RequirementCategory,
)


@dataclass(frozen=True)
class ContextChecklistItem:
    key: str
    item: str
    category: RequirementCategory
    priority: PriorityLevel
    explanation: str
    covered_keywords: tuple[str, ...]


# Curated MVP checklists for the 4 website contexts defined in Section 8.2.
# Each rule checks whether a relevant decision remains unanswered — it never
# assumes a feature is required.
CONTEXT_CHECKLISTS: dict[str, list[ContextChecklistItem]] = {
    "business_portfolio": [
        ContextChecklistItem(
            key="pages_list",
            item="Pages and sitemap structure",
            category="functional",
            priority="medium",
            explanation="Context checklist (Business/Portfolio): specific pages (e.g., Home, About, Services, Contact) were not listed.",
            covered_keywords=("page", "pages", "sitemap", "home", "about", "services", "portfolio page"),
        ),
        ContextChecklistItem(
            key="contact_method",
            item="Preferred customer contact method",
            category="functional",
            priority="medium",
            explanation="Context checklist (Business/Portfolio): how visitors should reach the business (contact form, email, phone, or WhatsApp) was not specified.",
            covered_keywords=("contact form", "whatsapp", "phone number", "email form", "contact method"),
        ),
        ContextChecklistItem(
            key="content_ownership",
            item="Content and imagery ownership",
            category="design_content",
            priority="medium",
            explanation="Context checklist (Business/Portfolio): who will supply text copy, logo, and photos was not stated.",
            covered_keywords=("content", "copy", "photos", "images", "logo", "assets", "branding"),
        ),
        ContextChecklistItem(
            key="launch_timeline",
            item="Target completion date or launch deadline",
            category="business_timeline",
            priority="high",
            explanation="Context checklist (Business/Portfolio): no target launch date or timeline constraint was provided.",
            covered_keywords=("deadline", "timeline", "launch", "date", "week", "month", "by "),
        ),
    ],
    "restaurant": [
        ContextChecklistItem(
            key="menu_format",
            item="Menu presentation and update format",
            category="design_content",
            priority="medium",
            explanation="Context checklist (Restaurant/Hospitality): whether the menu should be interactive web pages or downloadable PDF and who updates prices was not specified.",
            covered_keywords=("menu format", "pdf menu", "interactive menu", "update menu", "menu prices"),
        ),
        ContextChecklistItem(
            key="booking_details",
            item="Table booking / reservation workflow",
            category="functional",
            priority="high",
            explanation="Context checklist (Restaurant/Hospitality): reservation rules (time slots, party size, confirmation method, or external booking widget) were not specified.",
            covered_keywords=("reservation", "table booking", "time slot", "party size", "booking workflow", "book tables"),
        ),
        ContextChecklistItem(
            key="ordering_delivery",
            item="Dine-in only vs online ordering and delivery",
            category="business_timeline",
            priority="high",
            explanation="Context checklist (Restaurant/Hospitality): whether customers should only view the menu or place takeaway/delivery orders online was not clarified.",
            covered_keywords=("delivery", "takeaway", "pickup", "online ordering", "dine-in", "order online"),
        ),
        ContextChecklistItem(
            key="hours_location",
            item="Opening hours and location details",
            category="design_content",
            priority="medium",
            explanation="Context checklist (Restaurant/Hospitality): operating hours, address, or map embed requirements were not mentioned.",
            covered_keywords=("hours", "location", "address", "map", "directions"),
        ),
    ],
    "salon_service": [
        ContextChecklistItem(
            key="service_pricing",
            item="Services list and pricing display",
            category="design_content",
            priority="medium",
            explanation="Context checklist (Service/Booking): which services and whether prices/durations should be published were not specified.",
            covered_keywords=("services", "pricing", "prices", "rate card", "service list", "duration"),
        ),
        ContextChecklistItem(
            key="appointment_booking",
            item="Appointment booking method",
            category="functional",
            priority="high",
            explanation="Context checklist (Service/Booking): whether clients book slots directly online or request appointments via phone/WhatsApp/form was not specified.",
            covered_keywords=("appointment", "booking", "schedule", "calendar", "slot"),
        ),
        ContextChecklistItem(
            key="staff_selection",
            item="Staff or specialist selection",
            category="functional",
            priority="low",
            explanation="Context checklist (Service/Booking): whether customers need to choose a specific stylist or service provider was not stated.",
            covered_keywords=("staff", "stylist", "specialist", "therapist", "team member"),
        ),
        ContextChecklistItem(
            key="cancellation_policy",
            item="Booking deposit or cancellation policy",
            category="business_timeline",
            priority="medium",
            explanation="Context checklist (Service/Booking): cancellation rules or upfront booking deposits were not mentioned.",
            covered_keywords=("cancellation", "deposit", "reschedule", "no-show", "policy"),
        ),
    ],
    "catalogue_ecommerce": [
        ContextChecklistItem(
            key="catalogue_vs_checkout",
            item="Catalogue-only display vs online purchasing",
            category="functional",
            priority="high",
            explanation="Context checklist (Product Catalogue/E-Commerce): whether customers can check out online or only browse products was not confirmed.",
            covered_keywords=("checkout", "cart", "buy online", "online purchasing", "catalogue only", "catalog only", "ecommerce"),
        ),
        ContextChecklistItem(
            key="payment_method",
            item="Payment method and arrangements",
            category="technical",
            priority="high",
            explanation="Context checklist (Product Catalogue/E-Commerce): accepted payment methods (card, UPI, cash on delivery, invoice, or none if catalogue-only) were not supplied.",
            covered_keywords=("payment", "stripe", "upi", "paypal", "razorpay", "cash on delivery", "cod", "pay "),
        ),
        ContextChecklistItem(
            key="delivery_arrangements",
            item="Delivery, shipping, or pickup arrangements",
            category="business_timeline",
            priority="medium",
            explanation="Context checklist (Product Catalogue/E-Commerce): delivery zones, shipping fees, or in-store pickup options were not specified.",
            covered_keywords=("delivery", "shipping", "pickup", "courier", "dispatch"),
        ),
        ContextChecklistItem(
            key="product_categories",
            item="Product categories and approximate catalogue size",
            category="design_content",
            priority="medium",
            explanation="Context checklist (Product Catalogue/E-Commerce): product categories, variants (size/colour), and approximate product count were not specified.",
            covered_keywords=("categor", "variants", "sizes", "sku", "how many products", "catalogue size", "inventory size"),
        ),
        ContextChecklistItem(
            key="inventory_responsibility",
            item="Product and inventory update responsibility",
            category="business_timeline",
            priority="medium",
            explanation="Context checklist (Product Catalogue/E-Commerce): who will add new products and update stock/prices after launch was not stated.",
            covered_keywords=("inventory", "stock", "update product", "manage product", "admin", "cms"),
        ),
    ],
}

GENERAL_FALLBACK_CHECKLIST: list[ContextChecklistItem] = [
    ContextChecklistItem(
        key="pages_list",
        item="Pages and sitemap structure",
        category="functional",
        priority="medium",
        explanation="General scoping checklist: specific pages to include on the website were not listed.",
        covered_keywords=("page", "pages", "sitemap", "home", "about", "contact"),
    ),
    ContextChecklistItem(
        key="launch_timeline",
        item="Target completion date or launch deadline",
        category="business_timeline",
        priority="high",
        explanation="General scoping checklist: no expected completion date or launch timeline was provided.",
        covered_keywords=("deadline", "timeline", "launch", "date", "week", "month"),
    ),
    ContextChecklistItem(
        key="content_ownership",
        item="Content and media ownership",
        category="design_content",
        priority="medium",
        explanation="General scoping checklist: who will provide text copy, logo, and photos was not specified.",
        covered_keywords=("content", "copy", "photos", "images", "logo", "assets"),
    ),
]


def _normalize_for_match(text: str) -> str:
    return re.sub(r"\s+", " ", text.lower()).strip()


class GapAnalysisService:
    """Applies context-specific checklists to surface relevant unanswered decisions."""

    @staticmethod
    def find_missing_gaps(
        project_type: str | None,
        original_request: str,
        existing_candidates: list[ExtractedRequirementCandidate],
        client_answers_text: str = "",
    ) -> list[ExtractedRequirementCandidate]:
        checklist = CONTEXT_CHECKLISTS.get(project_type or "", GENERAL_FALLBACK_CHECKLIST)

        combined_existing = _normalize_for_match(
            " ".join(
                [
                    *(c.item for c in existing_candidates),
                    *(c.explanation for c in existing_candidates),
                ]
            )
        )
        combined_source = _normalize_for_match(f"{original_request} {client_answers_text}")

        added_gaps: list[ExtractedRequirementCandidate] = []
        for check in checklist:
            already_covered_by_extraction = any(
                kw in combined_existing for kw in check.covered_keywords
            )
            if already_covered_by_extraction:
                continue

            # If a well-specified request already explicitly stated concrete details for this item,
            # avoid duplicating it as missing (Section 13: "Well specified — avoid asking questions already answered").
            explicit_hits = sum(1 for kw in check.covered_keywords if kw in combined_source)
            if explicit_hits >= 2:
                continue

            added_gaps.append(
                ExtractedRequirementCandidate(
                    item=check.item,
                    category=check.category,
                    status="missing",
                    explanation=check.explanation,
                    priority=check.priority,
                    evidence_quote=None,
                    conflicting_quote=None,
                )
            )

        return added_gaps
