from fastapi import APIRouter, Depends, Header, Response
from sqlalchemy.orm import Session

from app.api.deps import limit_order_requests
from app.db.session import get_db
from app.schemas.waiter import (
    WaiterConfirmOrderResponse,
    WaiterRequestCreateIn,
    WaiterRequestCreateResponse,
    WaiterRequestOut,
)
from app.services.waiter_service import (
    confirm_waiter_request_order,
    create_waiter_request,
    get_waiter_request_by_tracking_token,
)

router = APIRouter(prefix="/waiter-requests", tags=["waiter-requests"])


@router.post(
    "",
    response_model=WaiterRequestCreateResponse,
    status_code=201,
    dependencies=[Depends(limit_order_requests)],
)
def submit_waiter_request(
    payload: WaiterRequestCreateIn,
    response: Response,
    db: Session = Depends(get_db),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    x_recovery_secret: str | None = Header(default=None, alias="X-Recovery-Secret"),
) -> WaiterRequestCreateResponse:
    """Create an ASSISTANCE_ONLY or CART_REVIEW waiter request with idempotency."""
    result = create_waiter_request(
        db,
        payload,
        header_idempotency_key=idempotency_key,
        header_recovery_secret=x_recovery_secret,
    )
    if result.duplicate:
        response.status_code = 200
    return result


@router.get("/{tracking_token}", response_model=WaiterRequestOut)
def track_waiter_request(
    tracking_token: str,
    db: Session = Depends(get_db),
) -> WaiterRequestOut:
    """Track a waiter request by unguessable tracking token."""
    return get_waiter_request_by_tracking_token(db, tracking_token)


@router.post("/{tracking_token}/confirm-order", response_model=WaiterConfirmOrderResponse)
def confirm_reviewed_cart_order(
    tracking_token: str,
    db: Session = Depends(get_db),
) -> WaiterConfirmOrderResponse:
    """Confirm a CART_REVIEW waiter request into a linked WAITER_ASSISTED food order."""
    return confirm_waiter_request_order(db, tracking_token)
