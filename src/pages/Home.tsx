import { CategoryShowcase } from '../components/home/CategoryShowcase'
import { FeaturedSection } from '../components/home/FeaturedSection'
import { HomeHero } from '../components/home/HomeHero'
import { MissionSection } from '../components/home/MissionSection'
import { useFeaturedListings } from '../hooks/useFeaturedListings'
import { CATEGORY_ENTRIES } from '../utils/categories'

/** HOME: the page owns data access; sections are presentational. */
export function Home() {
  const featured = useFeaturedListings()

  return (
    <>
      <HomeHero />
      <CategoryShowcase categories={CATEGORY_ENTRIES} />
      <FeaturedSection {...featured} />
      <MissionSection />
    </>
  )
}
