from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.entities import Client, Project
from app.schemas.project import ProjectCreateRequest


class ProjectService:
    """Create, retrieve and manage project records with immutable original requests."""

    @staticmethod
    def create_project(
        db: Session,
        user_id: UUID,
        payload: ProjectCreateRequest,
    ) -> Project:
        client_record: Client | None = None
        if payload.business_name or payload.contact or payload.business_type:
            client_record = Client(
                user_id=user_id,
                name=payload.business_name or "Unnamed Business",
                contact=payload.contact,
                business_type=payload.business_type,
            )
            db.add(client_record)
            db.flush()

        project = Project(
            client_id=client_record.client_id if client_record else None,
            user_id=user_id,
            original_request=payload.original_request,
            project_type=payload.project_type or payload.business_type,
            status="draft",
        )
        db.add(project)
        db.commit()
        db.refresh(project)

        if client_record is not None:
            project.client = client_record
        return project

    @staticmethod
    def list_projects(db: Session, user_id: UUID) -> list[Project]:
        stmt = (
            select(Project)
            .options(joinedload(Project.client))
            .where(Project.user_id == user_id)
            .order_by(Project.created_at.desc())
        )
        return list(db.scalars(stmt).all())

    @staticmethod
    def get_project(db: Session, user_id: UUID, project_id: UUID) -> Project | None:
        stmt = (
            select(Project)
            .options(joinedload(Project.client))
            .where(Project.project_id == project_id, Project.user_id == user_id)
        )
        return db.scalars(stmt).first()

    @staticmethod
    def delete_project(db: Session, user_id: UUID, project_id: UUID) -> bool:
        project = ProjectService.get_project(db=db, user_id=user_id, project_id=project_id)
        if project is None:
            return False
        db.delete(project)
        db.commit()
        return True
