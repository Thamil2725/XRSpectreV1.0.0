// In-memory hand-off of the camera stream from the instructions page to the
// exam page. React Router state cannot carry it: history.pushState
// structured-clones its state, and a MediaStream is not cloneable.
let handedOffStream = null;

export function handOffMediaStream(stream) {
  handedOffStream = stream;
}

// Returns the stream once; later calls return null (e.g. after a refresh the
// exam page simply asks for the camera again).
export function takeHandedOffMediaStream() {
  const stream = handedOffStream;
  handedOffStream = null;
  return stream;
}
