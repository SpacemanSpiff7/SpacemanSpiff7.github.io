-- Weekly totals (week starts Monday), last 8 weeks, by event and mission. Mission '(other)' groups ids the Worker does not know yet.
SELECT
  date(day, 'weekday 0', '-6 days') AS week_starting_monday,
  event,
  mission,
  SUM(n) AS total
FROM plays
WHERE day >= date('now', '-56 days')
GROUP BY week_starting_monday, event, mission
ORDER BY week_starting_monday DESC, event, mission;

-- Totals by country, last 28 days. ZZ means unknown.
SELECT
  country,
  event,
  SUM(n) AS total
FROM plays
WHERE day >= date('now', '-28 days')
GROUP BY country, event
ORDER BY total DESC, country, event;
