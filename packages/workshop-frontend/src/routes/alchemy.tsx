import { createFileRoute } from '@tanstack/react-router'
import AlchemyInventory from '../components/AlchemyInventory'
import { useDocumentTitle } from '../useDocumentTitle'

export const Route = createFileRoute('/alchemy')({ component: AlchemyPage })

function AlchemyPage() {
  useDocumentTitle('Alchemy')
  return <AlchemyInventory />
}
