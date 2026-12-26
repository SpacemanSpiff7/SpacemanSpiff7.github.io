-- One running total per UTC day, event, mission and country. Nothing else.
CREATE TABLE IF NOT EXISTS plays (
  day     TEXT    NOT NULL,
  event   TEXT    NOT NULL,
  mission TEXT    NOT NULL DEFAULT '',
  country TEXT    NOT NULL,
  n       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event, mission, country)
) WITHOUT ROWID;
