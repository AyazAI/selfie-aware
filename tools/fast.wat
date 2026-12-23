;; The two loops that take nearly all the time, four numbers at a time.
;; Build: node tools/wat.js (needs `npm i wabt`). brain.js has the same loops in JavaScript.
(module
  (memory (export "memory") 64)
  ;; y[0..cols] += sum over rows of x[r] * m[r][0..cols]   (cols is a multiple of 4)
  (func (export "mix") (param $x i32) (param $m i32) (param $y i32) (param $rows i32) (param $cols i32)
    (local $v f32) (local $s v128) (local $a i32) (local $b i32) (local $end i32) (local $bytes i32)
    (local.set $bytes (i32.shl (local.get $cols) (i32.const 2)))
    (local.set $end (i32.add (local.get $y) (local.get $bytes)))
    (loop $row
      (local.set $v (f32.load (local.get $x)))
      (if (f32.ne (local.get $v) (f32.const 0)) (then
        (local.set $s (f32x4.splat (local.get $v)))
        (local.set $a (local.get $m)) (local.set $b (local.get $y))
        (loop $col
          (v128.store (local.get $b) (f32x4.add (v128.load (local.get $b)) (f32x4.mul (local.get $s) (v128.load (local.get $a)))))
          (local.set $a (i32.add (local.get $a) (i32.const 16)))
          (local.set $b (i32.add (local.get $b) (i32.const 16)))
          (br_if $col (i32.lt_u (local.get $b) (local.get $end))))))
      (local.set $x (i32.add (local.get $x) (i32.const 4)))
      (local.set $m (i32.add (local.get $m) (local.get $bytes)))
      (br_if $row (local.tee $rows (i32.sub (local.get $rows) (i32.const 1))))))
  ;; m[r][0..cols] += x[r] * y[0..cols] for every row
  (func (export "spread") (param $x i32) (param $m i32) (param $y i32) (param $rows i32) (param $cols i32)
    (local $v f32) (local $s v128) (local $a i32) (local $b i32) (local $end i32) (local $bytes i32)
    (local.set $bytes (i32.shl (local.get $cols) (i32.const 2)))
    (local.set $end (i32.add (local.get $y) (local.get $bytes)))
    (loop $row
      (local.set $v (f32.load (local.get $x)))
      (if (f32.ne (local.get $v) (f32.const 0)) (then
        (local.set $s (f32x4.splat (local.get $v)))
        (local.set $a (local.get $m)) (local.set $b (local.get $y))
        (loop $col
          (v128.store (local.get $a) (f32x4.add (v128.load (local.get $a)) (f32x4.mul (local.get $s) (v128.load (local.get $b)))))
          (local.set $a (i32.add (local.get $a) (i32.const 16)))
          (local.set $b (i32.add (local.get $b) (i32.const 16)))
          (br_if $col (i32.lt_u (local.get $b) (local.get $end))))))
      (local.set $x (i32.add (local.get $x) (i32.const 4)))
      (local.set $m (i32.add (local.get $m) (local.get $bytes)))
      (br_if $row (local.tee $rows (i32.sub (local.get $rows) (i32.const 1)))))))
