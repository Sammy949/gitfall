import { fairCourse } from "./fair";
import type { Year } from "./year";
addEventListener("message", (e) => postMessage(fairCourse((e as MessageEvent<Year>).data)));
