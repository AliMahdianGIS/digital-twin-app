import seasons, { type Colour, type Season } from '../data/seasons'

interface Props {
  season: Season
}

const css = (colour: Colour) => `rgb(${colour.map((c) => Math.round(c * 255)).join(' ')})`

/** The same little tree through the year, in the leaf colours used on the map. */
const SeasonIcon = ({ season }: Props) => {
  const { leaves, accent, accentShare, leafiness } = seasons[season].trees

  return (
    <svg viewBox="0 0 16 16" className="size-4 max-sm:hidden" aria-hidden="true">
      <path
        d="M8 15.5V7M8 11 4.5 6.5M8 10l3.5-4.5M8 7.5 6.8 3M8 7l1.6-3.5M5.6 8 3 7.8M10.6 6.8l2.6.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      {leafiness > 0 && (
        <>
          <circle cx="5" cy="7.3" r="3.3" fill={css(leaves[0])} />
          <circle cx="11" cy="7.3" r="3.3" fill={css(leaves[0])} />
          <circle cx="8" cy="4.6" r="3.9" fill={css(leaves[1])} />
          {accentShare > 0 && (
            <>
              <circle cx="5" cy="6.6" r="1.4" fill={css(accent)} />
              <circle cx="9.4" cy="3.8" r="1.4" fill={css(accent)} />
              <circle cx="11.4" cy="8" r="1.2" fill={css(accent)} />
            </>
          )}
        </>
      )}
    </svg>
  )
}

export default SeasonIcon
