import { formatShowSchedule } from "../../utils/contentFormatters";

export default function ShowScheduleList({ schedules }) {
  const activeSchedules = Array.isArray(schedules) ? schedules : [];

  return (
    <ul className="show-schedule-list">
      {activeSchedules.length ? (
        activeSchedules.map((schedule, index) => (
          <li
            key={`${schedule.startTime}-${schedule.days.join("-")}-${index}`}
          >
            {formatShowSchedule(schedule)}
          </li>
        ))
      ) : (
        <li>Schedule to be announced</li>
      )}
    </ul>
  );
}
