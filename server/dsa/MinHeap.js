/**
 * Alert Priority Queue implemented as a custom binary Min-Heap.
 *
 * Priority levels:
 *   1: Emergency Vehicles inside zone (regardless of heading)
 *   2: Converging Vehicles (d_CPA < 15m) ordered by lowest t_CPA
 *   3: Red/Yellow Traffic Signals in forward ±20° cone
 *   4: Traffic Signs in forward ±20° cone
 */
export class MinHeap {
  constructor(comparator = MinHeap.defaultComparator) {
    this.heap = [];
    this.compare = comparator;
  }

  static defaultComparator(a, b) {
    if (a.priority !== b.priority) {
      return a.priority - b.priority;
    }
    const tA = a.timeToReach ?? Infinity;
    const tB = b.timeToReach ?? Infinity;
    if (tA !== tB) {
      return tA - tB;
    }
    return (a.distance ?? Infinity) - (b.distance ?? Infinity);
  }

  size() {
    return this.heap.length;
  }

  isEmpty() {
    return this.heap.length === 0;
  }

  peek() {
    return this.heap[0] ?? null;
  }

  push(item) {
    this.heap.push(item);
    this._bubbleUp(this.heap.length - 1);
  }

  pop() {
    if (this.heap.length === 0) return null;
    const min = this.heap[0];
    const last = this.heap.pop();
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this._sinkDown(0);
    }
    return min;
  }

  toArray() {
    return [...this.heap].sort(this.compare);
  }

  _bubbleUp(idx) {
    while (idx > 0) {
      const parentIdx = Math.floor((idx - 1) / 2);
      if (this.compare(this.heap[idx], this.heap[parentIdx]) < 0) {
        [this.heap[idx], this.heap[parentIdx]] = [this.heap[parentIdx], this.heap[idx]];
        idx = parentIdx;
      } else {
        break;
      }
    }
  }

  _sinkDown(idx) {
    const length = this.heap.length;
    while (true) {
      const left = 2 * idx + 1;
      const right = 2 * idx + 2;
      let smallest = idx;

      if (left < length && this.compare(this.heap[left], this.heap[smallest]) < 0) {
        smallest = left;
      }
      if (right < length && this.compare(this.heap[right], this.heap[smallest]) < 0) {
        smallest = right;
      }
      if (smallest !== idx) {
        [this.heap[idx], this.heap[smallest]] = [this.heap[smallest], this.heap[idx]];
        idx = smallest;
      } else {
        break;
      }
    }
  }
}
