from decimal import Decimal, ROUND_HALF_UP

TWO_DP = Decimal("0.01")
FOUR_DP = Decimal("0.0001")
DEFAULT_GST_RATE = Decimal("0.0500")


def quantize_money(value: Decimal) -> Decimal:
    """Round a monetary Decimal value to 2 decimal places using ROUND_HALF_UP."""
    return Decimal(value).quantize(TWO_DP, rounding=ROUND_HALF_UP)


def quantize_rate(value: Decimal) -> Decimal:
    """Round a tax rate Decimal value to 4 decimal places using ROUND_HALF_UP."""
    return Decimal(value).quantize(FOUR_DP, rounding=ROUND_HALF_UP)


def calculate_order_totals(
    subtotal: Decimal,
    gst_rate: Decimal = DEFAULT_GST_RATE,
) -> tuple[Decimal, Decimal, Decimal]:
    """Calculate rounded (subtotal, gst_amount, total_amount) using ROUND_HALF_UP."""
    clean_subtotal = quantize_money(subtotal)
    clean_rate = quantize_rate(gst_rate)
    gst_amount = quantize_money(clean_subtotal * clean_rate)
    total_amount = quantize_money(clean_subtotal + gst_amount)
    return clean_subtotal, gst_amount, total_amount
