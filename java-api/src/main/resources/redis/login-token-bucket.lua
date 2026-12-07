local capacity = tonumber(ARGV[1])
local refill_ms = tonumber(ARGV[2])
local clock = redis.call('TIME')
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)
local current = redis.call('HMGET', KEYS[1], 'tokens', 'updated_at')
local updated_at = tonumber(current[2]) or now
now = math.max(now, updated_at)
local tokens = math.min(capacity, (tonumber(current[1]) or capacity) + (now - updated_at) / refill_ms)
local retry_after = 0
if tokens >= 1 then
    tokens = tokens - 1
else
    retry_after = math.ceil((1 - tokens) * refill_ms / 1000)
end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'updated_at', now)
redis.call('PEXPIRE', KEYS[1], capacity * refill_ms)
return retry_after
