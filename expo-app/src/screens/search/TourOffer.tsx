import { closeTour, openTour } from '../../tour/tour';
import { Banner } from '../../ui/Banner';
import { Button, IconButton } from '../../ui/Button';

/** The one small offer of the tour, for whoever used the app before it had one. */
export function TourOffer() {
  return (
    <Banner
      text="A short tour shows the main steps."
      action={
        <>
          <Button size="small" title="Take the tour" onPress={openTour} />
          <IconButton plain kind="ghost" size="small" icon="close" label="No tour" onPress={closeTour} />
        </>
      }
    />
  );
}
