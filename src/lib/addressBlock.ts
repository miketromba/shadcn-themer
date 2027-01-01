/**
 * The block of addresses one visitor holds, for counting requests by visitor.
 * An IPv6 host usually has a whole /64 to itself, so it counts as that block:
 * by single address it could bring a new one with every request. An IPv4
 * address counts as itself, also when it is written the IPv6 way.
 */
export function addressBlock(address: string): string {
	const ip = address.trim().toLowerCase()
	if (!ip.includes(':')) return ip

	const mapped = ip.match(/^[0:]*:ffff:(\d+(?:\.\d+){3})$/)
	if (mapped) return mapped[1]

	const [head, tail] = ip.split('%')[0].split('::')
	const groups = head ? head.split(':') : []
	if (tail !== undefined) {
		const rest = tail ? tail.split(':') : []
		// A dotted IPv4 ending stands for two groups
		const width = rest.length + (tail.includes('.') ? 1 : 0)
		const zeros = Math.max(0, 8 - groups.length - width)
		groups.push(...Array<string>(zeros).fill('0'), ...rest)
	}
	const block = groups.slice(0, 4).map(group => group.replace(/^0+(?=.)/, ''))
	return `${block.join(':')}::`
}
