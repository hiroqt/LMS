import { lazyScreen } from "../../shared/lib/lazyScreen";

/*
 * Class meetings (D-072). The role apps use these: the class page's live banner, Start button,
 * and Meetings tab, and the full-screen meeting page. The meeting page and LiveKit's client load
 * only when a meeting is opened (a recorded budget exception, kept out of the install cache).
 */
export { LiveMeetingBanner, MeetingsTab, StartMeetingButton } from "./components/ClassMeetings";
export { MyMeetingsPanel } from "./components/MyMeetingsPanel";
export type { Meeting, MyMeeting } from "./api/meetings";
export type { MeetingRoomPageProps } from "./room/MeetingRoomPage";
export type { MeetingDetailsPageProps } from "./components/MeetingDetailsPage";
/** One meeting's page in the class: attendance (instructor), the saved chat (class). */
export const MeetingDetailsPage = lazyScreen(() => import("./components/MeetingDetailsPage"));
export const MeetingRoomPage = lazyScreen(() => import("./room/MeetingRoomPage"));
