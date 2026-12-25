// The nine holes. Units are the 600 x 900 play area; angles are in radians, times in seconds.
//   outline  closed wall around the course      walls   open wall lines inside it
//   blocks   closed walls inside it             sand, water   ellipses [x, y, rx, ry]
//   slopes   { x, y, w, h, ax, ay }: pushes a rolling ball by (ax, ay) units/s2
//   movers   bars that slide:  { len, angle, from, to, period }
//            or spin:          { len, center, spin }
export const HOLES = [
  {
    name: 'First Putt',
    par: 2,
    tee: [300, 740],
    cup: [300, 170],
    outline: [[200, 60], [400, 60], [400, 830], [200, 830]]
  },
  {
    name: 'The Bend',
    par: 2,
    tee: [165, 745],
    cup: [455, 175],
    outline: [[70, 830], [70, 215], [205, 80], [540, 80], [540, 270], [260, 270], [260, 830]]
  },
  {
    name: 'Sandy Diamond',
    par: 3,
    tee: [300, 750],
    cup: [300, 150],
    outline: [[130, 60], [470, 60], [540, 130], [540, 760], [470, 830], [130, 830], [60, 760], [60, 130]],
    blocks: [[[300, 370], [385, 460], [300, 550], [215, 460]]],
    sand: [[150, 300, 62, 48], [450, 300, 62, 48]]
  },
  {
    name: 'Duck Pond',
    par: 3,
    tee: [160, 750],
    cup: [430, 150],
    outline: [[60, 330], [260, 60], [540, 60], [540, 560], [340, 830], [60, 830]],
    water: [[300, 440, 125, 95]],
    sand: [[455, 270, 55, 38]]
  },
  {
    name: 'Side Hill',
    par: 3,
    tee: [200, 750],
    cup: [220, 145],
    outline: [[110, 60], [490, 60], [490, 830], [110, 830]],
    slopes: [{ x: 110, y: 300, w: 380, h: 290, ax: 170, ay: 0 }],
    water: [[455, 445, 48, 95]],
    walls: [[[110, 240], [260, 240]]]
  },
  {
    name: 'Gatekeeper',
    par: 3,
    tee: [300, 750],
    cup: [300, 150],
    outline: [[110, 60], [490, 60], [490, 830], [110, 830]],
    walls: [[[110, 470], [215, 470]], [[385, 470], [490, 470]]],
    movers: [{ len: 90, angle: 0, from: [200, 385], to: [400, 385], period: 4.2 }],
    sand: [[185, 170, 50, 60], [415, 170, 50, 60]]
  },
  {
    name: 'Zigzag',
    par: 4,
    tee: [150, 750],
    cup: [150, 135],
    outline: [[60, 60], [540, 60], [540, 830], [60, 830]],
    walls: [[[60, 640], [375, 640]], [[540, 440], [225, 440]], [[60, 240], [375, 240]]]
  },
  {
    name: 'Windmill',
    par: 3,
    tee: [300, 770],
    cup: [300, 125],
    outline: [
      [225, 830], [225, 660], [90, 545], [90, 325], [225, 210], [225, 60],
      [375, 60], [375, 210], [510, 325], [510, 545], [375, 660], [375, 830]
    ],
    movers: [{ len: 230, center: [300, 435], spin: 1.3 }]
  },
  {
    name: 'Grand Finale',
    par: 5,
    tee: [135, 755],
    cup: [465, 145],
    outline: [[50, 130], [130, 50], [540, 50], [550, 60], [550, 750], [470, 830], [50, 830]],
    walls: [[[220, 830], [220, 240]], [[385, 50], [385, 640]]],
    slopes: [{ x: 385, y: 330, w: 165, h: 200, ax: 0, ay: 150 }],
    water: [[245, 440, 32, 90]],
    sand: [[135, 420, 50, 45]],
    movers: [{ len: 80, center: [385, 740], spin: -1.6 }]
  }
];
