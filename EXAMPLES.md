# Worked examples

These readings use the sample catalogue in `public/samples/`, two feeds one
week apart. They show how to read the signals, not just the numbers. This
file is documentation only. It changes nothing at runtime.

## Headphones: fast drain, steady price

Stock falls quickly while the price holds. That is demand, not a discount
doing the work. Velocity is high, days of cover shrink, and the signal reads
as a hot seller. This is the reorder conversation to have first.

## Keyboard: price drop

The price falls between snapshots. If stock also drains, read the two
together before calling it demand. A discount can pull sales forward, and
the velocity may not survive the price going back up.

## Webcam: sold out

Stock reaches zero. Drain is capped by what was there, so true demand may
be higher than the measured velocity. Days of cover is zero either way.
Treat sold out as a floor on demand, not an exact reading.

## Desk lamp: left the feed

The product vanishes from the second snapshot. That can mean delisted, out
of range, or a feed problem. It is a question for the supplier, not a
sales signal.

## Monitor: new in feed

A product appears for the first time. There is no drain yet, so there is no
velocity. Wait for the next snapshot before judging it.

## The restock trap

If a supplier restocks between snapshots, measured drain understates real
sales. Shorter gaps between snapshots make every reading above cleaner.
Weekly is a good rhythm for most catalogues.
