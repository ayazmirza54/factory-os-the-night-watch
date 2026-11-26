from typing import Literal, Optional

from pydantic import BaseModel, Field

FailureClass = Literal["LATE_UPSTREAM_FILE", "DISK_FULL", "DB_TIMEOUT", "DATA_QUALITY_REJECT", "CODE_OR_CONFIG_BUG", "UNKNOWN"]
Action = Literal["RERUN_FROM_CHECKPOINT", "EXTEND_FILE_WAIT", "CLEAR_TEMP_SPACE", "NONE"]
Risk = Literal["LOW", "MEDIUM", "HIGH"]
Tier = Literal["AUTO", "GATE", "HELD", "ESCALATE"]
CLASSES = list(FailureClass.__args__)


class ClassScores(BaseModel):
    LATE_UPSTREAM_FILE: float = Field(ge=0, le=1)
    DISK_FULL: float = Field(ge=0, le=1)
    DB_TIMEOUT: float = Field(ge=0, le=1)
    DATA_QUALITY_REJECT: float = Field(ge=0, le=1)
    CODE_OR_CONFIG_BUG: float = Field(ge=0, le=1)
    UNKNOWN: float = Field(ge=0, le=1)


class Evidence(BaseModel):
    line_no: int
    text: str


class ActionParams(BaseModel):
    checkpoint: Optional[str] = None
    extra_wait_minutes: Optional[int] = None


class Decision(BaseModel):
    incident_id: str
    failure_class: FailureClass
    class_scores: ClassScores
    evidence: list[Evidence]
    proposed_action: Action
    action_params: ActionParams
    risk: Risk
    summary_en: str
    summary_hi: str


class GateResult(BaseModel):
    tier: Tier
    confidence: float
    raw_score: float
    reasons: list[str]
