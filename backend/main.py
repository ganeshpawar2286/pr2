from datetime import date as DateType, timedelta
from pathlib import Path
from typing import List, Optional

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Field, Session, SQLModel, select, create_engine


BASE_DIR = Path(__file__).resolve().parent
DATABASE_DIR = BASE_DIR / "databases"
DATABASE_DIR.mkdir(parents=True, exist_ok=True)
DATABASE_URL = f"sqlite:///{(DATABASE_DIR / 'dairy.db').as_posix()}"
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})


class Customer(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    contact: Optional[str] = None
    rate_per_liter: float = 0.0
    active: bool = True


class RateChart(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    fat_value: float
    rate: float


class CustomerCreate(SQLModel):
    name: str
    contact: Optional[str] = None
    rate_per_liter: float = 0.0


class Entry(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    customer_id: int = Field(foreign_key="customer.id")
    entry_date: DateType
    session: str
    liters: float
    fat: Optional[float] = None
    amount: float


class EntryCreate(SQLModel):
    customer_id: int
    entry_date: DateType = Field(default_factory=DateType.today)
    session: str
    liters: float
    fat: Optional[float] = None


class EntryOut(SQLModel):
    id: int
    customer_id: int
    customer_name: str
    entry_date: DateType
    session: str
    liters: float
    fat: Optional[float]
    amount: float


class WeekDay(SQLModel):
    entry_date: DateType
    session: str
    liters: float
    fat: Optional[float]
    amount: float


class WeekReport(SQLModel):
    customer_id: int
    customer_name: str
    week_start: DateType
    week_end: DateType
    items: List[WeekDay]
    total_liters: float
    total_amount: float


def init_db() -> None:
    SQLModel.metadata.create_all(engine)


def get_session():
    with Session(engine) as session:
        yield session


app = FastAPI(title="Dairy Management API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup():
    init_db()


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/rate-chart", response_model=List[RateChart])
def list_rate_chart(session: Session = Depends(get_session)):
    rates = session.exec(select(RateChart).order_by(RateChart.fat_value)).all()
    return rates


@app.post("/rate-chart", response_model=RateChart)
def create_rate(rate: RateChart, session: Session = Depends(get_session)):
    session.add(rate)
    session.commit()
    session.refresh(rate)
    return rate


@app.delete("/rate-chart/{rate_id}")
def delete_rate(rate_id: int, session: Session = Depends(get_session)):
    rate = session.get(RateChart, rate_id)
    if not rate:
        raise HTTPException(status_code=404, detail="Rate not found")
    session.delete(rate)
    session.commit()
    return {"success": True}


@app.get("/customers", response_model=List[Customer])
def list_customers(session: Session = Depends(get_session)):
    customers = session.exec(select(Customer).where(Customer.active == True)).all()
    return customers


@app.post("/customers", response_model=Customer)
def create_customer(customer: CustomerCreate, session: Session = Depends(get_session)):
    if customer.rate_per_liter < 0:
        raise HTTPException(status_code=400, detail="Rate must be positive")
    db_customer = Customer(**customer.dict())
    session.add(db_customer)
    session.commit()
    session.refresh(db_customer)
    return db_customer


@app.post("/entries", response_model=EntryOut)
def create_entry(
    payload: EntryCreate,
    session: Session = Depends(get_session),
):
    customer = session.get(Customer, payload.customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    if payload.session not in {"morning", "evening"}:
        raise HTTPException(status_code=400, detail="Session must be morning or evening")

    # Calculate amount based on FAT percentage
    if payload.fat is not None:
        # Find exact FAT value match from rate chart
        rate_query = select(RateChart).where(RateChart.fat_value == payload.fat)
        rate_chart = session.exec(rate_query).first()
        rate = rate_chart.rate if rate_chart else customer.rate_per_liter
    else:
        rate = customer.rate_per_liter
    
    amount = (payload.liters or 0) * rate
    entry = Entry(
        customer_id=payload.customer_id,
        entry_date=payload.entry_date,
        session=payload.session,
        liters=payload.liters,
        fat=payload.fat,
        amount=amount,
    )
    session.add(entry)
    session.commit()
    session.refresh(entry)
    return EntryOut(
        id=entry.id,
        customer_id=entry.customer_id,
        customer_name=customer.name,
        entry_date=entry.entry_date,
        session=entry.session,
        liters=entry.liters,
        fat=entry.fat,
        amount=entry.amount,
    )


@app.get("/entries", response_model=List[EntryOut])
def list_entries(
    date_value: Optional[DateType] = Query(default=None, alias="date"),
    session_filter: Optional[str] = Query(default=None, alias="session"),
    session_db: Session = Depends(get_session),
):
    query = select(Entry, Customer).join(Customer, Entry.customer_id == Customer.id)
    if date_value:
        query = query.where(Entry.entry_date == date_value)
    if session_filter:
        query = query.where(Entry.session == session_filter)

    rows = session_db.exec(query).all()
    result: List[EntryOut] = []
    for entry, customer in rows:
        result.append(
            EntryOut(
                id=entry.id,
                customer_id=entry.customer_id,
                customer_name=customer.name,
                entry_date=entry.entry_date,
                session=entry.session,
                liters=entry.liters,
                fat=entry.fat,
                amount=entry.amount,
            )
        )
    return result


@app.get("/reports/week", response_model=WeekReport)
def week_report(
    customer_id: int,
    end_date: DateType = Query(default_factory=DateType.today),
    session_db: Session = Depends(get_session),
):
    customer = session_db.get(Customer, customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    start_date = end_date - timedelta(days=6)
    query = (
        select(Entry)
        .where(Entry.customer_id == customer_id)
        .where(Entry.entry_date.between(start_date, end_date))
        .order_by(Entry.entry_date)
    )
    entries = session_db.exec(query).all()

    items: List[WeekDay] = []
    total_liters = 0.0
    total_amount = 0.0
    for entry in entries:
        items.append(
            WeekDay(
                entry_date=entry.entry_date,
                session=entry.session,
                liters=entry.liters,
                fat=entry.fat,
                amount=entry.amount,
            )
        )
        total_liters += entry.liters
        total_amount += entry.amount

    return WeekReport(
        customer_id=customer.id,
        customer_name=customer.name,
        week_start=start_date,
        week_end=end_date,
        items=items,
        total_liters=round(total_liters, 2),
        total_amount=round(total_amount, 2),
    )
