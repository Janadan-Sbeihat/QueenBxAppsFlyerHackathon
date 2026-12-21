import './MissionCity.css'

// Each pair marks the left edge and roof height of a building.
const distantBlocks = [
  [0, 192], [62, 244], [136, 161], [189, 252], [224, 175], [269, 222],
  [335, 253], [381, 190], [431, 275], [466, 229], [514, 294], [580, 311],
  [620, 286], [651, 337], [690, 325], [735, 366], [789, 328], [831, 283],
  [884, 318], [920, 244], [969, 285], [1011, 224], [1056, 166], [1109, 264],
  [1141, 249], [1203, 196], [1270, 280], [1314, 211], [1363, 157], [1424, 198],
]

const nearBlocks = [
  [0, 264], [53, 326], [112, 269], [164, 330], [203, 311], [270, 352],
  [319, 310], [383, 358], [422, 294], [481, 349], [523, 323], [578, 375],
  [634, 389], [685, 368], [730, 408], [794, 371], [838, 338], [889, 374],
  [921, 314], [983, 351], [1040, 282], [1086, 334], [1142, 317], [1186, 269],
  [1237, 322], [1297, 244], [1361, 290], [1401, 223],
]

function CityBlocks({ blocks, distant = false }) {
  return (
    <g opacity={distant ? .68 : 1}>
      {blocks.map(([x, y], index) => {
        const width = (blocks[index + 1]?.[0] ?? 1460) - x
        const height = 500 - y
        const face = width - 10
        const columns = Math.floor((face - 4) / 10)
        return (
          <g key={x} transform={`translate(${x} ${y})`}>
            {distant && index % 3 === 1 && (
              <path d="M10 0v-10h5v-28h2v28h6V0" fill="#303399" />
            )}
            <rect width={width} height={height} fill={distant ? '#3434a4' : 'url(#city-near)'} />
            <rect x={face} width="10" height={height} fill="#070939" opacity=".4" />
            <path d={`M0 0h${face}`} stroke="#6173ef" strokeWidth="2" opacity=".5" />
            <rect
              x="0" y="0" width={columns * 10} height={height - 10}
              fill="url(#city-lights)" opacity={distant ? .44 : .52}
              transform={`translate(${(face - columns * 10) / 2} 7)`}
            />
          </g>
        )
      })}
    </g>
  )
}

// The tower, its antenna and its lights share one local coordinate system.
// The skyline is cropped as a whole on narrow screens.
function Tower({ x, y, width, rows, period, delay }) {
  const height = 500 - y

  return (
    <g transform={`translate(${x} ${y}) scale(${width / 80} 1)`}>
      <path d="M40 0v-70m-19 73v-31m43 32v-45" stroke="#283085" strokeWidth="2" />
      <circle cx="40" cy="-70" r="2.6" fill="#7df9ff" />
      <path d="M9 5v-18h16v-12h10v-18h10v18h10v12h15V5" fill="#171d67" />
      <path d="M10-12h15v-12h10" fill="none" stroke="#6771ff" strokeWidth="2" />
      <path d={`M0 ${height}V5L58 0l22 6v${height - 6}`} fill="url(#city-tower)" />
      <path d={`M58 0l22 6v${height - 6}H58Z`} fill="#070e41" opacity=".6" />
      <path d="M0 80V5L58 0l22 6" fill="none" stroke="#636aff" strokeWidth="2" />
      <path d="M5 12l48-4" stroke="#75eaff" strokeWidth="3" />
      <path d="M65 18v87m7-84v51" stroke="#764ceb" strokeWidth="2" />
      <g style={{ '--period': `${period}s` }}>
        {Array.from({ length: rows }, (_, row) => (
          <path
            key={row}
            className="mission-city-windows"
            transform={`translate(10 ${24 + row * 19})`}
            d={row % 3 === 0 ? 'M0 0h40v5H0z' : 'M0 0h9v6H0zM15 0h9v6h-9zM30 0h10v6H30z'}
            fill={row % 4 < 2 ? '#48eaff' : '#ce76ff'}
            style={{ animationDelay: `${delay - row * .23}s` }}
          />
        ))}
      </g>
    </g>
  )
}

export default function MissionCity() {
  return (
    <div className="mission-map-city" aria-hidden="true">
      <svg className="mission-city-skyline" viewBox="0 0 1440 500" preserveAspectRatio="none">
        <defs>
          <linearGradient id="city-tower" x2="0" y2="1">
            <stop stopColor="#101c66" />
            <stop offset=".44" stopColor="#22267f" />
            <stop offset=".8" stopColor="#47249b" />
            <stop offset="1" stopColor="#211965" />
          </linearGradient>
          <linearGradient id="city-near" x2="0" y2="1">
            <stop stopColor="#10236e" />
            <stop offset=".7" stopColor="#111553" />
            <stop offset="1" stopColor="#080f3a" />
          </linearGradient>
          <pattern id="city-lights" width="60" height="74" patternUnits="userSpaceOnUse">
            <path fill="#44dfff" d="M2 3h6v5H2zM12 3h6v5h-6zM32 17h6v4h-6zM22 45h6v5h-6zM32 45h6v5h-6zM42 45h6v5h-6zM2 59h6v5H2z" />
            <path fill="#bd67ff" d="M32 3h6v5h-6zM2 17h6v4H2zM12 31h6v5h-6zM22 31h6v5h-6zM42 31h6v5h-6zM12 59h6v5h-6zM42 59h6v5h-6z" />
          </pattern>
        </defs>

        <CityBlocks blocks={distantBlocks} distant />
        <Tower x={51} y={93} width={76} rows={11} period={5.6} delay={-1.8} />
        <Tower x={188} y={228} width={58} rows={3} period={6.8} delay={-4.3} />
        <Tower x={302} y={119} width={90} rows={10} period={6.2} delay={-.4} />
        <Tower x={1077} y={211} width={72} rows={5} period={4.8} delay={-2.7} />
        <Tower x={1320} y={88} width={59} rows={9} period={7.4} delay={-5.5} />
        <CityBlocks blocks={nearBlocks} />
      </svg>
    </div>
  )
}
