from fastapi import APIRouter, Depends, Header, Response
from sqlalchemy.orm import Session

from app.api.deps import limit_order_requests
from app.db.session import get_db
from app.schemas.order import OrderCreateIn, OrderCreateResponse, OrderOut
from app.services.order_service import create_direct_order, get_order_by_tracking_token

router = APIRouter(prefix="/orders", tags=["orders"])


@router.post(
    "",
    response_model=OrderCreateResponse,
    status_code=201,
    dependencies=[Depends(limit_order_requests)],
)
def submit_direct_order(
    payload: OrderCreateIn,
    response: Response,
    db: Session = Depends(get_db),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    x_recovery_secret: str | None = Header(default=None, alias="X-Recovery-Secret"),
) -> OrderCreateResponse:
    """Submit a customer direct order with server-side pricing, GST, and idempotency."""
    result = create_direct_order(
        db,
        payload,
        header_idempotency_key=idempotency_key,
        header_recovery_secret=x_recovery_secret,
    )
    if result.duplicate:
        response.status_code = 200
    return result


@router.get("/{tracking_token}", response_model=OrderOut)
def track_order(
    tracking_token: str,
    db: Session = Depends(get_db),
) -> OrderOut:
    """Fetch order details and live kitchen status using the unguessable tracking token."""
    return get_order_by_tracking_token(db, tracking_token)
