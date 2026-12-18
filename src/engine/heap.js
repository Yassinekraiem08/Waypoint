// One entry per open vertex. An indexed queue also makes the peak frontier
// a count of actual pending vertices, without stale entries from relaxations.
export class MinQueue {
  constructor(n) {
    this.ids = []
    this.pos = new Int32Array(n).fill(-1)
    this.key = new Float64Array(n)
    this.tie = new Float64Array(n)
  }

  get size() { return this.ids.length }
  get first() { return this.ids[0] }
  get min() { return this.key[this.first] ?? Infinity }

  before(a, b) {
    if (this.key[a] !== this.key[b]) return this.key[a] < this.key[b]
    if (this.tie[a] !== this.tie[b]) return this.tie[a] < this.tie[b]
    return a < b
  }

  swap(i, j) {
    const a = this.ids[i], b = this.ids[j]
    this.ids[i] = b
    this.ids[j] = a
    this.pos[a] = j
    this.pos[b] = i
  }

  repair(i) {
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (!this.before(this.ids[i], this.ids[parent])) break
      this.swap(i, parent)
      i = parent
    }
    while (i * 2 + 1 < this.size) {
      let child = i * 2 + 1
      if (child + 1 < this.size && this.before(this.ids[child + 1], this.ids[child])) child++
      if (!this.before(this.ids[child], this.ids[i])) break
      this.swap(i, child)
      i = child
    }
  }

  set(id, key, tie = 0) {
    if (this.pos[id] === -1) {
      this.pos[id] = this.size
      this.ids.push(id)
    }
    this.key[id] = key
    this.tie[id] = tie
    this.repair(this.pos[id])
  }

  delete(id) {
    const i = this.pos[id]
    if (i === -1) return
    const last = this.ids.pop()
    this.pos[id] = -1
    if (last === id) return
    this.ids[i] = last
    this.pos[last] = i
    this.repair(i)
  }

  pop() {
    const first = this.first
    if (first !== undefined) this.delete(first)
    return first
  }
}
