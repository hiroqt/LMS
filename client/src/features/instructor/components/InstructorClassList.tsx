import { classContent, classMark, enrolledCount, subjectOf } from "../api/selectors";
import type { RoleStore } from "../api/types";
import { InstructorClassCard } from "./InstructorClassCard";

type Room = RoleStore["classrooms"][number];

/** The instructor's classes as cards. There is no table view (D-089). */
export function InstructorClassList({ store, rooms, onOpen, tile = false }: { store: RoleStore; rooms: Room[]; onOpen: (room: Room) => void; tile?: boolean }) {
  return (
    // As many columns as fit; cards share the row evenly, so no cell is left empty beside them.
    <ul className="m-0 grid flex-1 list-none auto-rows-fr grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3 p-0">
      {rooms.map((room, index) => {
        const subject = subjectOf(store, room);
        const content = classContent(store, room.id);
        return (
          <li key={room.id}>
            <InstructorClassCard
              title={subject?.title ?? "Classroom"}
              section={room.section}
              mark={classMark(subject)}
              term={room.term}
              tile={tile}
              index={index}
              students={enrolledCount(store, room.id)}
              coursework={content.exams.length + content.activities.length}
              onOpen={() => onOpen(room)}
            />
          </li>
        );
      })}
    </ul>
  );
}
