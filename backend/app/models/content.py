import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, IdMixin, SoftDeleteMixin
from app.models.core import FK


class Testimonial(IdMixin, Base):
    __tablename__ = "testimonials"
    name: Mapped[str] = mapped_column(String(150))
    photo: Mapped[str | None] = mapped_column(Text, nullable=True)
    role: Mapped[str | None] = mapped_column(String(150), nullable=True)
    rating: Mapped[int] = mapped_column(Integer, default=5)
    body: Mapped[str] = mapped_column(Text)
    branch_id: Mapped[uuid.UUID | None] = mapped_column(FK("branches"), nullable=True)
    program_id: Mapped[uuid.UUID | None] = mapped_column(FK("programs"), nullable=True)
    is_featured: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    source: Mapped[str] = mapped_column(String(20), default="manual")


class Faq(IdMixin, Base):
    __tablename__ = "faqs"
    question: Mapped[str] = mapped_column(String(500))
    answer_html: Mapped[str] = mapped_column(Text)
    category: Mapped[str | None] = mapped_column(String(80), nullable=True)
    page: Mapped[str | None] = mapped_column(String(50), nullable=True)
    sort: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class GalleryItem(IdMixin, Base):
    __tablename__ = "gallery_items"
    url: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(String(10), default="image")
    caption: Mapped[str | None] = mapped_column(String(300), nullable=True)
    alt: Mapped[str | None] = mapped_column(String(300), nullable=True)
    branch_id: Mapped[uuid.UUID | None] = mapped_column(FK("branches"), nullable=True)
    category: Mapped[str | None] = mapped_column(String(80), nullable=True)
    sort: Mapped[int] = mapped_column(Integer, default=0)


class BlogCategory(IdMixin, Base):
    __tablename__ = "blog_categories"
    slug: Mapped[str] = mapped_column(String(150), unique=True)
    name: Mapped[str] = mapped_column(String(150))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)


class BlogPost(IdMixin, SoftDeleteMixin, Base):
    __tablename__ = "blog_posts"
    slug: Mapped[str] = mapped_column(String(200), unique=True)
    title: Mapped[str] = mapped_column(String(250))
    excerpt: Mapped[str | None] = mapped_column(Text, nullable=True)
    content_html: Mapped[str] = mapped_column(Text, default="")
    cover_image: Mapped[str | None] = mapped_column(Text, nullable=True)
    cover_alt: Mapped[str | None] = mapped_column(String(300), nullable=True)
    category_id: Mapped[uuid.UUID | None] = mapped_column(FK("blog_categories"), nullable=True)
    tags: Mapped[list | None] = mapped_column(JSONB, default=list)
    author_id: Mapped[uuid.UUID | None] = mapped_column(FK("users"), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="draft")
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reading_minutes: Mapped[int] = mapped_column(Integer, default=1)
    seo: Mapped[dict | None] = mapped_column(JSONB, default=dict)
    is_featured: Mapped[bool] = mapped_column(Boolean, default=False)


class Page(IdMixin, SoftDeleteMixin, Base):
    __tablename__ = "pages"
    slug: Mapped[str] = mapped_column(String(150), unique=True)
    title: Mapped[str] = mapped_column(String(250))
    blocks: Mapped[list | None] = mapped_column(JSONB, default=list)
    seo: Mapped[dict | None] = mapped_column(JSONB, default=dict)
    status: Mapped[str] = mapped_column(String(20), default="published")


class Offer(IdMixin, Base):
    __tablename__ = "offers"
    title: Mapped[str] = mapped_column(String(250))
    subtitle: Mapped[str | None] = mapped_column(String(500), nullable=True)
    cta_label: Mapped[str | None] = mapped_column(String(80), nullable=True)
    cta_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    image: Mapped[str | None] = mapped_column(Text, nullable=True)
    kind: Mapped[str] = mapped_column(String(20), default="top_bar")
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class JobPosting(IdMixin, Base):
    __tablename__ = "job_postings"
    slug: Mapped[str] = mapped_column(String(150), unique=True)
    title: Mapped[str] = mapped_column(String(250))
    dept: Mapped[str | None] = mapped_column(String(100), nullable=True)
    location: Mapped[str | None] = mapped_column(String(150), nullable=True)
    type: Mapped[str | None] = mapped_column(String(40), nullable=True)
    description_html: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
