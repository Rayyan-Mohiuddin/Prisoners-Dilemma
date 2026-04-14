# models.py
from datetime import datetime
import uuid
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()

def uuid4_hex():
    return uuid.uuid4().hex

class Tournament(db.Model):
    __tablename__ = "tournaments"
    id = db.Column(db.String(32), primary_key=True, default=uuid4_hex)
    name = db.Column(db.String(255), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    rounds = db.Column(db.Integer, nullable=True)
    noise = db.Column(db.Float, nullable=True)
    meta = db.Column(db.JSON, nullable=True)  # tournament metadata (optional)
    # store results as JSON: { participants: [{strategy,score,coop_rate,...}], winners: [...], history_link: 'path', summary: '...' }
    results = db.Column(db.JSON, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name or f"Tournament {self.id}",
            "date": (self.created_at.isoformat() + "Z") if self.created_at else None,
            "rounds": self.rounds,
            "noise": self.noise,
            "meta": self.meta,
            "results": self.results
        }


# GRADUAL TWOTATS 