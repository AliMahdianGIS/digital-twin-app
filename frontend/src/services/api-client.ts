import axios from 'axios'

const axiosInstance = axios.create({
  baseURL: '/api',
  // Not just any 2xx: download managers such as IDM can swallow the data and answer 204.
  validateStatus: (status) => status === 200,
})

class APIClient {
  endpoint: string

  constructor(endpoint: string) {
    this.endpoint = endpoint
  }

  getBinary = () =>
    axiosInstance
      .get<ArrayBuffer>(this.endpoint, { responseType: 'arraybuffer' })
      .then((res) => res.data)
}

export default APIClient
