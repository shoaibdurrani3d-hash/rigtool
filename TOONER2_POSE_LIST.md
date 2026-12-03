# Tooner 2 – animation and pose list (from the owner's reference sheets, 2026-12-03)

Source: `animation_poses.zip`, 6 images:
- **A** – a big doodle sheet, about 200 small stick figures doing everyday things.
- **B** – 20 casual "lifestyle" poses (phones, sitting, leaning).
- **C** – "Dynamic poses reference – action & movement": 8 rows of 10, numbered R/J/C/W/V/H/M/F.
- **D** – 30 activity poses with props. The other 2 images are the same 30, one drawn shaded.

Each entry has a type:
- **Animation (A)**: a motion that plays over time. A **cycle** loops (walk, run); a **one-shot** plays once (jump, punch).
- **Pose (P)**: a held drawing. It is still used in animation as a key pose, or as the start and end of a move.

`+prop` means the character holds or uses an object, which needs a prop attached to a hand. `2 chars` means two characters interact.

---

## 1. Locomotion – cycles (the core of the motion library)

| # | Name | Type | Reference |
|---|------|------|-----------|
| 1 | Walk (normal) | A cycle | A, B17, D (backpack walk) |
| 2 | Walk – looking at phone | A cycle +prop | B17 |
| 3 | Walk – carrying a cup | A cycle +prop | B6 |
| 4 | Walk with backpack | A cycle +prop | D |
| 5 | Run (10 stages: contact, down, passing, up, sprint lean) | A cycle | C R-01…R-10 |
| 6 | Sprint (strong forward lean) | A cycle | C R-06, R-10 |
| 7 | Skip / hop | A cycle | A |
| 8 | Sneak / tiptoe walk | A cycle | C H-01, H-04 |
| 9 | Crawl (hands and knees) | A cycle | A, C H-10 |
| 10 | Zombie / tired shuffle | A cycle | A |
| 11 | Swim | A cycle | A |
| 12 | Skateboard – push and ride | A cycle +prop | A, B7 |
| 13 | Ice skating glide (arabesque) | A cycle +prop | D |
| 14 | Tightrope walk (arms out, balance) | A cycle | D |
| 15 | Climb ladder / pole | A cycle | C V-01 |
| 16 | Climb rope | A cycle +prop | C V-02, D |
| 17 | Superhero flying | A cycle | D |
| 18 | Walking a dog | A cycle +prop | A |

## 2. Jumping and leaping – one-shots

| # | Name | Type | Reference |
|---|------|------|-----------|
| 19 | Anticipation crouch → take-off | A one-shot | C J-01 |
| 20 | Star jump (arms and legs out) | A one-shot | C J-02 |
| 21 | Joy jump (arms up, knee up) | A one-shot | A, C J-03 |
| 22 | Long leap / dive forward | A one-shot | C J-04, J-05 |
| 23 | Split leap | A one-shot | C J-06, J-08 |
| 24 | Tuck jump | A one-shot | C J-09 |
| 25 | Landing (absorb, knees bend) | A one-shot | C J-07, J-10 |
| 26 | Vault over a box / wall | A one-shot | C V-04…V-07 |
| 27 | Climb over a ledge → sit on it | A one-shot | C V-07, V-08 |
| 28 | Hang from a bar / ledge, pull up | A one-shot | C V-09, V-10, D (hanging upside down) |
| 29 | Handstand (balance) | P / A loop | A, D |

## 3. Fighting and combat

| # | Name | Type | Reference |
|---|------|------|-----------|
| 30 | Ready stance / guard | P | C C-01, C-03, C-10 |
| 31 | Boxing guard (bounce) | A cycle | C C-02 |
| 32 | Punch (jab, straight) | A one-shot | C C-04, C-06 |
| 33 | Block | A one-shot | C C-05 |
| 34 | High kick | A one-shot | C C-07 |
| 35 | Dodge / duck | A one-shot | C C-08 |
| 36 | Side kick | A one-shot | C C-09 |

## 4. Sword and weapon actions (+prop)

| # | Name | Type | Reference |
|---|------|------|-----------|
| 37 | Thrust / lunge | A one-shot | C W-01, W-07, W-10 |
| 38 | Planted sword (resting) | P | C W-02 |
| 39 | Guard high / ready | P | C W-03, W-04 |
| 40 | Overhead strike | A one-shot | C W-05, W-08 |
| 41 | Low guard → upward slash | A one-shot | C W-06 |
| 42 | Side slash | A one-shot | C W-09 |
| 43 | Knight: sword + shield stance | P | D |
| 44 | Archery: draw and release | A one-shot | D |

## 5. Crouching and stealth

| # | Name | Type | Reference |
|---|------|------|-----------|
| 45 | Crouch (low, both feet) | P | C H-02, H-08, B4, B18 |
| 46 | Crouch hide / peek around | P | C H-03, H-07, A |
| 47 | Kneel on one knee | P | C H-09, A (proposing) |
| 48 | Crouch – taking a photo | P +prop | B16 |
| 49 | Peeking through a keyhole | P | D |

## 6. Magic and powers

| # | Name | Type | Reference |
|---|------|------|-----------|
| 50 | Cast stance → fireball throw | A one-shot | C M-01, M-03, M-04 |
| 51 | Two-hand charge | A loop | C M-02, M-08 |
| 52 | Energy blast / beam (push forward) | A one-shot | C M-05, M-06 |
| 53 | Recoil from a blast | A one-shot | C M-07 |
| 54 | Overhead cast | A one-shot | C M-09 |
| 55 | Levitating orb (kneel, hand up) | P / loop | C M-10 |

## 7. Falling and injured

| # | Name | Type | Reference |
|---|------|------|-----------|
| 56 | Fall backward | A one-shot | C F-01, F-06 |
| 57 | Knocked down, lying | P | C F-02, F-08 |
| 58 | Stumble / trip forward | A one-shot | C F-03, F-04 |
| 59 | Tumble / flip in the air | A one-shot | C F-05 |
| 60 | Sit-fall (land on the bottom) | A one-shot | C F-07 |
| 61 | Flailing / losing balance | A loop | C F-09, F-10 |

## 8. Acting and emotions (gestures, mostly short loops)

| # | Name | Type | Reference |
|---|------|------|-----------|
| 62 | Idle / neutral stand (breathing) | A loop | A |
| 63 | Wave (hello / bye) | A loop | A |
| 64 | Cheer – both arms up | A one-shot | A |
| 65 | Shrug | A one-shot | A |
| 66 | Arms crossed | P | A, B5 |
| 67 | Scratch head (confused) | A loop | A |
| 68 | Cry / sad, face in hands | A loop | A |
| 69 | Shy / embarrassed (hand on face) | P | A |
| 70 | In love (heart above) | P | A |
| 71 | Bored, hands on ears | P | A |
| 72 | Point up / point at something | P | A |
| 73 | Flex muscles | P | A |
| 74 | Thinker (chin on fist, seated) | P | D, B20 |
| 75 | Tired – head down on a table | P | A |
| 76 | Pray / bow down (kneel, forehead to ground) | P | D |
| 77 | Peace sign / shaka / hang-loose | P | B1, B13, A |
| 78 | Hand on hip | P | B14 |
| 79 | Dance – generic bounce | A cycle | A |
| 80 | Tango / dip (couple) | A one-shot, 2 chars | D |

## 9. Sitting, lying and leaning (poses)

| # | Name | Type | Reference |
|---|------|------|-----------|
| 81 | Sit on a bed edge | P | B3 |
| 82 | Sit cross-legged (drawing / tablet) | P +prop | B9, A (meditate) |
| 83 | Lean back in a chair, feet on the table, hands behind head | P | B10 |
| 84 | Sit on a stool | P | B12 |
| 85 | Kneel – selfie | P +prop | B11 |
| 86 | Lie on the stomach, chin on hands, feet up | P | B15, A |
| 87 | Lie on the back / sunbathe | P | A |
| 88 | Lie in a hammock | P +prop | D |
| 89 | Lean on a wall / pole | P | B5, B19 |
| 90 | Sit on the floor, hugging knees / relaxed | P | A |
| 91 | Sit on a big ball / bounce | A loop | A |
| 92 | Sit fishing | P +prop (rod bob loop) | D |

## 10. Actions with props (loops while doing something)

| # | Name | Type | Reference |
|---|------|------|-----------|
| 93 | Phone – look / scroll | A loop +prop | B4, B8, B12, B17 |
| 94 | Selfie (arm out) | P +prop | B1, B2, B11, B14, B20 |
| 95 | Drink from a cup / bottle | A one-shot +prop | B6, A |
| 96 | Eat at a table (fork and knife) | A loop +prop | A |
| 97 | Read a book / newspaper / map / scroll | A loop +prop | A, D |
| 98 | Write (quill / pen) | A loop +prop | D, A |
| 99 | Type on a laptop | A loop +prop | A |
| 100 | Paint at an easel | A loop +prop | D |
| 101 | Draw on paper | A loop +prop | A |
| 102 | Sweep (broom) | A loop +prop | D, A |
| 103 | Garden: dig / plant a flower | A loop +prop | D, A |
| 104 | Water plants / pour | A loop +prop | A |
| 105 | Carry a box (front / overhead) | A walk-variant +prop | A |
| 106 | Carry a stack of books overhead | P +prop | A |
| 107 | Push / roll a big snowball | A loop +prop | D |
| 108 | Pull a rope | A loop +prop | A |
| 109 | Hold a lantern | P +prop | D |
| 110 | Hold a baby | P +prop | D, A |
| 111 | Hold a giant key | P +prop | D |
| 112 | Fly a kite (run, arm up) | A cycle +prop | D |
| 113 | Hula hoop | A cycle +prop | D |
| 114 | Juggle | A loop +prop | A |
| 115 | Spin a ball on a finger / dribble a basketball | A loop +prop | A |
| 116 | Kick a football | A one-shot +prop | A |
| 117 | Build a house of cards | A loop +prop | D |
| 118 | Blow bubbles | A loop +prop | A |
| 119 | Dangle a toy for a cat | A loop +prop | D |
| 120 | Look through a telescope / magnifier | P +prop | A |
| 121 | Take a photo (camera) | P +prop | B16 |
| 122 | Cook – stir a pot (chef) | A loop +prop | A |
| 123 | Waiter – tray with a bottle | P +prop | A |
| 124 | Hold a sign / clipboard / list | P +prop | A |
| 125 | Wave a flag | A loop +prop | A |
| 126 | Magic hat trick | A one-shot +prop | A |

## 11. Music

| # | Name | Type | Reference |
|---|------|------|-----------|
| 127 | Guitar | A loop +prop | A |
| 128 | Violin | A loop +prop | D |
| 129 | Trumpet | A loop +prop | A |
| 130 | Accordion | A loop +prop | A |
| 131 | Drums | A loop +prop | D |
| 132 | Sing into a microphone | A loop +prop | A |

## 12. Two-character interactions (2 chars)

| # | Name | Type | Reference |
|---|------|------|-----------|
| 133 | Holding hands, walking | A cycle | A |
| 134 | Hug | A one-shot | A |
| 135 | High five | A one-shot | A |
| 136 | Handshake | A one-shot | A |
| 137 | Piggyback | A walk-variant | A |
| 138 | Talking at a table | A loop | A |
| 139 | Two friends: one thinking, one taking a selfie | P | B20 |
| 140 | Tango / dip | A one-shot | D |

---

## What the motion library needs (C3)

- **Start with cycles** (section 1: walk, run, sneak, crawl, skip). Each one is defined once per role (thigh, shin, upper arm…), plays in every view through the two angles per bone, and travels on the ground with the feet planted.
- **One-shots** (jump, punch, fall, cast) need anticipation → action → follow-through timing. They should start and end on a matching pose, so they blend from and back into idle or walk.
- **Poses** become a pose library. One click applies a pose to a character; blend 0–100% from the current pose, with an exaggeration slider (phase C4).
- **About 60 entries need props** (cup, phone, sword, broom…). That means attaching an object to a hand bone, so it follows the hand and turns with the view.
- **About 8 entries need two characters** (hug, handshake, high five, tango). That means keyed contact between hands, using pins.
- **Limbs off the ground or curled** (handstand, hanging upside down, crawl, pray / bow, hammock, lying) need whole-body rotation beyond standing. The hips tilt and forward/back already handle that.
