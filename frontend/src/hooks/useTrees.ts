import { useQuery } from '@tanstack/react-query'
import APIClient from '../services/api-client'
import decodeTrees from '../services/trees/decodeTrees'

const apiClient = new APIClient('/trees/')

/** All registered trees, downloaded once per visit. */
const useTrees = () =>
  useQuery({
    queryKey: ['trees'],
    queryFn: () => apiClient.getBinary().then(decodeTrees),
    staleTime: Infinity,
    gcTime: Infinity,
  })

export default useTrees
